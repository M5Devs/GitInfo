import { isGoogleSourceHost } from '../utils/gerritHosts';
import { buildFirstCommitMeta, type FirstCommitInfo } from '../utils/projectAge';
import { CORS_PROXY_FALLBACK_MESSAGE, CorsProxyError, fetchWithCorsProxy } from './corsProxy';
import {
  PlatformApiError,
  type IssueMetricsResult,
  type PlatformDriver,
  type RepoData,
  type RepoSizeSource,
} from './types';

export function parseGerritJson<T>(rawText: string): T {
  const sanitized = rawText.replace(/^\)\]\}'\s*/, '').trim();
  return JSON.parse(sanitized) as T;
}

interface GitilesProject {
  name?: string;
  clone_url?: string;
  description?: string;
  mirror_url?: string;
  original_url?: string;
}

interface GitilesRef {
  value?: string;
}

type GitilesRefs = Record<string, GitilesRef>;

interface GitilesPerson {
  name?: string;
  email?: string;
  time?: string;
}

interface GitilesCommit {
  commit?: string;
  author?: GitilesPerson;
  committer?: GitilesPerson;
  message?: string;
}

interface GitilesLogResponse {
  log?: GitilesCommit[];
  next?: string;
}

interface GerritProject {
  id?: string;
  name?: string;
  description?: string;
  state?: string;
  mirror_url?: string;
  original_url?: string;
  web_links?: Array<{ name?: string; url?: string }>;
}

interface GerritBranch {
  ref?: string;
  revision?: string;
}

interface GerritChange {
  subject?: string;
  submitted?: string;
  updated?: string;
}

const GERRIT_AVATAR = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1e293b"/><text x="32" y="43" font-family="monospace" font-size="30" font-weight="700" text-anchor="middle" fill="#a5b4fc">G</text></svg>'
)}`;

function normalizeHost(customHost?: string): string {
  const value = customHost
    ?.trim()
    .replace(/^https?:\/\//i, '')
    .split('/')[0];
  return value || 'gerrit.wikimedia.org';
}

function normalizeBasePath(basePath?: string): string {
  return (basePath || '').replace(/^\/+|\/+$/g, '');
}

function getBaseUrl(host: string, basePath?: string): string {
  const normalizedPath = normalizeBasePath(basePath);
  return `https://${host}${normalizedPath ? `/${normalizedPath}` : ''}`;
}

function encodeProject(project: string): string {
  return project.split('/').map(encodeURIComponent).join('/');
}

function encodeRef(ref: string): string {
  return ref.split('/').map(encodeURIComponent).join('/');
}

function splitProject(project: string, host: string): { owner: string; repo: string } {
  const parts = project.split('/').filter(Boolean);
  if (parts.length > 1) {
    return { owner: parts.slice(0, -1).join('/'), repo: parts[parts.length - 1] };
  }
  return { owner: host.split('.')[0] || 'Gerrit', repo: parts[0] || project };
}

function pickBranch(branches: string[]): string {
  if (branches.includes('main')) return 'main';
  if (branches.includes('master')) return 'master';
  return branches[0] || 'main';
}

function pickGerritBranch(branches: GerritBranch[]): string {
  const head = branches.find((branch) => branch.ref === 'HEAD' && branch.revision);
  if (head?.revision) return head.revision;

  const heads = branches
    .map((branch) => branch.ref)
    .filter((ref): ref is string => Boolean(ref?.startsWith('refs/heads/')))
    .map((ref) => ref.slice('refs/heads/'.length));

  return pickBranch(heads);
}

function normalizeTime(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function isHtmlResponse(response: Response): boolean {
  return (response.headers.get('content-type') || '').toLowerCase().includes('text/html');
}

async function fetchGerritJson<T>(url: string): Promise<T> {
  const response = await fetchWithCorsProxy(url, {
    headers: { Accept: 'application/json' },
  });

  if (!response?.ok) {
    if (response?.status === 404) {
      throw new PlatformApiError('gerrit', 'Gerrit project was not found or is private.', 404);
    }
    if (response?.status === 403) {
      throw new PlatformApiError('gerrit', 'This Gerrit project requires access.', 403);
    }
    if (response?.status === 429) {
      throw new PlatformApiError(
        'gerrit',
        'Gerrit rate limit exceeded. Please try again later.',
        429,
        { isRateLimit: true }
      );
    }
    throw new PlatformApiError(
      'gerrit',
      `Gerrit API error (${response?.status ?? 0}): ${response?.statusText || 'Unknown error'}`,
      response?.status ?? 0
    );
  }

  if (isHtmlResponse(response)) {
    throw new PlatformApiError(
      'gerrit',
      'Gerrit returned a login page instead of JSON. This project may require access.',
      403
    );
  }

  return parseGerritJson<T>(await response.text());
}

async function fetchOptionalGerritJson<T>(url: string): Promise<T | null> {
  try {
    return await fetchGerritJson<T>(url);
  } catch {
    return null;
  }
}

interface ArchiveSizeProbe {
  sizeKb: number | null;
  stream: boolean;
}

async function probeArchiveSize(archiveUrl: string): Promise<ArchiveSizeProbe> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  const empty: ArchiveSizeProbe = { sizeKb: null, stream: false };

  try {
    const response = await fetchWithCorsProxy(archiveUrl, {
      method: 'HEAD',
      signal: controller.signal,
    });
    if (!response?.ok) return empty;

    const contentLength = response.headers.get('content-length');
    if (contentLength) {
      const bytes = Number(contentLength);
      return {
        sizeKb: Number.isFinite(bytes) && bytes > 0 ? bytes / 1024 : null,
        stream: false,
      };
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const transferEncoding = (response.headers.get('transfer-encoding') || '').toLowerCase();
    const isArchiveStream =
      transferEncoding.includes('chunked') ||
      !contentType ||
      /gzip|tar|octet-stream/.test(contentType);

    return { sizeKb: null, stream: isArchiveStream };
  } catch {
    return empty;
  } finally {
    clearTimeout(timeout);
  }
}

function buildArchiveUrl(host: string, project: string, branch: string): string {
  return `https://${host}/${encodeProject(project)}/+archive/refs/heads/${encodeRef(
    branch
  )}.tar.gz`;
}

function getGitilesWebUrl(projectInfo: GerritProject): string | null {
  const link = projectInfo.web_links?.find((item) => {
    const url = item.url || '';
    const name = item.name?.toLowerCase() || '';
    return (
      Boolean(url) &&
      (name.includes('gitiles') ||
        url.includes('googlesource.com') ||
        url.includes('/g/') ||
        url.includes('git.libreoffice.org'))
    );
  });

  return link?.url?.replace(/\/+$/g, '') || null;
}

function shortCommitSha(value?: string): string | undefined {
  const sha = value?.trim();
  return sha ? sha.slice(0, 7) : undefined;
}

async function fetchGitilesLatestCommit(
  logBaseUrl: string,
  branch: string
): Promise<GitilesCommit | null> {
  const response = await fetchOptionalGerritJson<GitilesLogResponse>(
    `${logBaseUrl}/+log/${encodeRef(branch)}/?format=JSON&n=1`
  );

  const latest = response?.log?.[0];
  return latest?.commit ? latest : null;
}

async function fetchGitilesFirstCommit(
  logBaseUrl: string,
  branch: string
): Promise<FirstCommitInfo | null> {
  const response = await fetchOptionalGerritJson<GitilesLogResponse>(
    `${logBaseUrl}/+log/${encodeRef(branch)}/?format=JSON&n=100`
  );

  if (!response?.next || !Array.isArray(response.log) || response.log.length === 0) {
    const root = response?.log?.[response.log.length - 1];
    const sha = root?.commit;
    const date = root?.author?.time || root?.committer?.time;
    return date || sha ? { date, url: sha ? `${logBaseUrl}/+/${sha}` : undefined } : null;
  }

  return null;
}

function buildGerritArchiveUrl(
  host: string,
  basePath: string,
  project: string,
  branch: string,
  projectInfo: GerritProject
): string {
  const webLink = projectInfo.web_links?.find((link) => link.url);
  const linkUrl = webLink?.url?.replace(/\/+$/g, '') || '';
  const linkName = webLink?.name?.toLowerCase() || '';

  if (
    linkName.includes('gitiles') ||
    linkUrl.includes('googlesource.com') ||
    linkUrl.includes('/g/') ||
    linkUrl.includes('git.libreoffice.org')
  ) {
    return `${linkUrl}/+archive/refs/heads/${encodeRef(branch)}.tar.gz`;
  }

  if (linkUrl.includes('github.com')) {
    return `${linkUrl}/archive/refs/heads/${encodeRef(branch)}.tar.gz`;
  }

  if (linkName === 'gitea') {
    return `${linkUrl}/archive/${encodeRef(branch)}.tar.gz`;
  }

  return `${getBaseUrl(host, basePath)}/${encodeProject(project)}/+archive/refs/heads/${encodeRef(
    branch
  )}.tar.gz`;
}

function buildGitilesRepo(
  host: string,
  project: string,
  projectInfo: GitilesProject,
  branches: GitilesRefs,
  commit: GitilesCommit | null,
  archiveProbe: ArchiveSizeProbe,
  firstCommit: FirstCommitInfo | null = null
): RepoData {
  const branch = pickBranch(Object.keys(branches));
  const { owner, repo } = splitProject(project, host);
  const archiveUrl = buildArchiveUrl(host, project, branch);
  const webUrl = `https://${host}/${encodeProject(project)}`;
  const latestCommit = commit?.commit || branches[branch]?.value || '';
  const lastCommitTime =
    commit?.author?.time || commit?.committer?.time || '';
  const archiveSizeKb = archiveProbe.sizeKb;
  const sizeSource: RepoSizeSource | undefined =
    archiveSizeKb !== null ? 'archive' : archiveProbe.stream ? 'stream' : undefined;
  const firstCommitMeta = buildFirstCommitMeta(firstCommit?.date, firstCommit?.url);

  return {
    platform: 'gerrit',
    host,
    owner,
    repo,
    name: projectInfo.name || project,
    description: projectInfo.description || firstLine(commit?.message) || '',
    isPrivate: false,
    sizeRawKb: archiveSizeKb ?? 0,
    ...(sizeSource ? { sizeSource } : {}),
    ...(archiveSizeKb !== null
      ? { isEstimatedSourceSize: true, zipSnapshotSizeKb: archiveSizeKb }
      : {}),
    stars: 0,
    forks: 0,
    openIssues: 0,
    latestCommit: latestCommit || undefined,
    latestCommitSha: shortCommitSha(latestCommit),
    latestCommitUrl: latestCommit ? `${webUrl}/+/${latestCommit}` : undefined,
    ...firstCommitMeta,
    issueMetrics: null,
    issuesDisabled: true,
    prsDisabled: true,
    watchers: 0,
    license: 'No License',
    defaultBranch: branch,
    lastPushed: normalizeTime(lastCommitTime),
    languages: {},
    zipDownloadUrl: archiveUrl,
    shallowCloneUrl: projectInfo.clone_url || webUrl,
    htmlUrl: webUrl,
    avatarUrl: GERRIT_AVATAR,
    homepage: null,
    mirrorUrl: projectInfo.mirror_url,
    originalUrl: projectInfo.original_url,
  };
}

function firstLine(value?: string): string {
  return (value || '').split('\n')[0].trim();
}

function buildGerritRestRepo(
  host: string,
  basePath: string,
  project: string,
  projectInfo: GerritProject,
  branches: GerritBranch[],
  latestChange: GerritChange | null,
  archiveUrl: string,
  archiveProbe: ArchiveSizeProbe,
  firstCommit: FirstCommitInfo | null = null,
  latestLogCommit: GitilesCommit | null = null
): RepoData {
  const branch = pickGerritBranch(branches);
  const { owner, repo } = splitProject(project, host);
  const baseUrl = getBaseUrl(host, basePath);
  const webLink = projectInfo.web_links?.find((link) => link.url)?.url;
  const latestCommit =
    latestLogCommit?.commit ||
    branches.find((item) => item.ref === `refs/heads/${branch}`)?.revision ||
    branches.find((item) => item.ref === 'HEAD')?.revision ||
    '';
  const latestCommitTime = latestLogCommit?.author?.time || latestLogCommit?.committer?.time;
  const gitilesWebUrl = getGitilesWebUrl(projectInfo);
  const archiveSizeKb = archiveProbe.sizeKb;
  const sizeSource: RepoSizeSource | undefined =
    archiveSizeKb !== null ? 'archive' : archiveProbe.stream ? 'stream' : undefined;
  const firstCommitMeta = buildFirstCommitMeta(firstCommit?.date, firstCommit?.url);

  return {
    platform: 'gerrit',
    host: `${host}${normalizeBasePath(basePath) ? `/${normalizeBasePath(basePath)}` : ''}`,
    owner,
    repo,
    name: projectInfo.name || project,
    description:
      projectInfo.description || firstLine(latestLogCommit?.message || latestChange?.subject) || '',
    isPrivate: false,
    sizeRawKb: archiveSizeKb ?? 0,
    ...(sizeSource ? { sizeSource } : {}),
    ...(archiveSizeKb !== null
      ? { isEstimatedSourceSize: true, zipSnapshotSizeKb: archiveSizeKb }
      : {}),
    stars: 0,
    forks: 0,
    openIssues: 0,
    latestCommit: latestCommit || undefined,
    latestCommitSha: shortCommitSha(latestCommit),
    latestCommitUrl:
      latestCommit && gitilesWebUrl ? `${gitilesWebUrl}/+/${latestCommit}` : undefined,
    ...firstCommitMeta,
    issueMetrics: null,
    issuesDisabled: true,
    prsDisabled: true,
    watchers: 0,
    license: 'No License',
    defaultBranch: branch,
    lastPushed: normalizeTime(
      latestCommitTime || latestChange?.submitted || latestChange?.updated
    ),
    languages: {},
    zipDownloadUrl: archiveUrl,
    shallowCloneUrl: `${baseUrl}/${encodeProject(project)}`,
    htmlUrl: webLink || `${baseUrl}/${encodeProject(project)}`,
    avatarUrl: GERRIT_AVATAR,
    homepage: null,
    mirrorUrl: projectInfo.mirror_url,
    originalUrl: projectInfo.original_url,
  };
}

export class GerritDriver implements PlatformDriver {
  readonly platform = 'gerrit' as const;

  async fetchRepo(
    owner: string,
    repo: string,
    _tokenOverride?: string,
    customHost?: string,
    basePath?: string,
    projectOverride?: string
  ): Promise<RepoData> {
    const host = normalizeHost(customHost);
    const project = projectOverride || [owner, repo].filter(Boolean).join('/');
    const normalizedBasePath = normalizeBasePath(basePath);

    if (!project) {
      throw new PlatformApiError('gerrit', 'A Gerrit project path is required.', 400);
    }

    try {
      if (isGoogleSourceHost(host)) {
        const encodedProject = encodeProject(project);
        const baseUrl = getBaseUrl(host, normalizedBasePath);
        const projectInfo = await fetchGerritJson<GitilesProject>(
          `${baseUrl}/${encodedProject}/?format=JSON`
        );
        const branches =
          (await fetchOptionalGerritJson<GitilesRefs>(
            `${baseUrl}/${encodedProject}/+refs/heads/?format=JSON`
          )) || {};
        const branch = pickBranch(Object.keys(branches));
        const latestCommit =
          (await fetchGitilesLatestCommit(`${baseUrl}/${encodedProject}`, branch)) ||
          (await fetchOptionalGerritJson<GitilesCommit>(
            `${baseUrl}/${encodedProject}/+/refs/heads/${encodeRef(branch)}?format=JSON`
          ));
        const [archiveProbe, firstCommit] = await Promise.all([
          probeArchiveSize(buildArchiveUrl(host, project, branch)),
          fetchGitilesFirstCommit(`${baseUrl}/${encodedProject}`, branch),
        ]);

        return buildGitilesRepo(
          host,
          project,
          projectInfo,
          branches,
          latestCommit,
          archiveProbe,
          firstCommit
        );
      }

      const baseUrl = getBaseUrl(host, normalizedBasePath);
      const encodedProject = encodeURIComponent(project);
      const [projectInfo, branches, latestChange] = await Promise.all([
        fetchGerritJson<GerritProject>(`${baseUrl}/projects/${encodedProject}`),
        fetchOptionalGerritJson<GerritBranch[]>(
          `${baseUrl}/projects/${encodedProject}/branches`
        ).then((result) => result || []),
        fetchOptionalGerritJson<GerritChange[]>(
          `${baseUrl}/changes/?q=${encodeURIComponent(
            `project:${project} status:merged`
          )}&n=1`
        ).then((changes) => (Array.isArray(changes) ? changes[0] || null : null)),
      ]);
      const branch = pickGerritBranch(branches);
      const archiveUrl = buildGerritArchiveUrl(
        host,
        normalizedBasePath,
        project,
        branch,
        projectInfo
      );
      const gitilesWebUrl = getGitilesWebUrl(projectInfo);
      const [archiveProbe, firstCommit, latestLogCommit] = await Promise.all([
        probeArchiveSize(archiveUrl),
        gitilesWebUrl
          ? fetchGitilesFirstCommit(gitilesWebUrl, branch)
          : Promise.resolve(null),
        gitilesWebUrl
          ? fetchGitilesLatestCommit(gitilesWebUrl, branch)
          : Promise.resolve(null),
      ]);

      return buildGerritRestRepo(
        host,
        normalizedBasePath,
        project,
        projectInfo,
        branches,
        latestChange,
        archiveUrl,
        archiveProbe,
        firstCommit,
        latestLogCommit
      );
    } catch (error) {
      if (error instanceof PlatformApiError) {
        throw error;
      }

      if (error instanceof CorsProxyError) {
        throw new PlatformApiError('gerrit', CORS_PROXY_FALLBACK_MESSAGE, 0, {
          isCorsBlocked: true,
        });
      }

      throw new PlatformApiError(
        'gerrit',
        'Network error. Please check your internet connection and try again.',
        0
      );
    }
  }

  async getIssuesAndPrs(): Promise<IssueMetricsResult> {
    return {
      isAvailable: false,
      metrics: null,
      issuesDisabled: true,
      prsDisabled: true,
    };
  }
}
