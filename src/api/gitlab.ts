import { setStoredGitLabToken } from '../utils/auth';
import { buildFirstCommitMeta, type FirstCommitInfo } from '../utils/projectAge';
import { CORS_PROXY_FALLBACK_MESSAGE, CorsProxyError, fetchWithCorsFallback } from './corsProxy';
import {
  buildIssueMetrics,
  readJsonArray,
  readTotalCount,
  roundRate,
  unavailableIssueMetrics,
} from './issueMetrics';
import { getEffectiveGitLabToken } from './tokens';
import {
  PlatformApiError,
  type IssueMetrics,
  type IssueMetricsResult,
  type IssueStateFlags,
  type PlatformDriver,
  type RepoData,
  type RepoSizeSource,
} from './types';

const BYTES_PER_LANGUAGE_PERCENT_ESTIMATE = 1024 * 1024;

interface GitLabProject {
  id: number;
  name: string;
  path: string;
  path_with_namespace: string;
  description: string | null;
  visibility: string;
  web_url: string;
  avatar_url: string | null;
  default_branch: string | null;
  created_at?: string;
  last_activity_at: string;
  star_count: number;
  forks_count: number;
  open_issues_count: number;
  issues_enabled?: boolean;
  issues_access_level?: string;
  merge_requests_enabled?: boolean;
  merge_requests_access_level?: string;
  statistics?: {
    repository_size?: number;
    commit_count?: number;
  } | null;
  namespace?: {
    full_path?: string;
    path?: string;
    avatar_url?: string | null;
  };
  license?: {
    name?: string;
    nickname?: string;
    spdx_identifier?: string;
  } | null;
  mirror_url?: string | null;
  original_url?: string | null;
}

interface GitLabCommit {
  id?: string;
  created_at?: string;
  authored_date?: string;
  committed_date?: string;
  web_url?: string;
}

function getGitLabHeaders(token?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  const value = token?.trim();
  if (!value) {
    return headers;
  }

  // OAuth access tokens are 64 hex characters. PATs (glpat-*) and custom
  // access tokens must use the PRIVATE-TOKEN header instead.
  if (/^[a-f0-9]{64}$/i.test(value)) {
    headers.Authorization = `Bearer ${value}`;
  } else {
    headers['PRIVATE-TOKEN'] = value;
  }

  return headers;
}

function normalizeHost(customHost?: string, fallback = 'gitlab.com'): string {
  const value = customHost?.trim().replace(/^https?:\/\//i, '').replace(/\/+$/g, '');
  return value || fallback;
}

function isGitLabIssuesDisabled(project: GitLabProject): boolean {
  return project.issues_enabled === false || project.issues_access_level === 'disabled';
}

function isGitLabPrsDisabled(project: GitLabProject): boolean {
  return (
    project.merge_requests_enabled === false ||
    project.merge_requests_access_level === 'disabled'
  );
}

async function fetchGitLabCount(
  url: string,
  headers: Record<string, string>,
  pageSize = 1
): Promise<number | null> {
  try {
    const response = await fetchWithCorsFallback(url, { headers });
    if (!response?.ok) return null;

    const total = readTotalCount(response);
    if (total !== null) return total;

    const items = await readJsonArray(response);
    return items.length < pageSize ? items.length : null;
  } catch {
    return null;
  }
}

interface GitLabIssueCounts {
  available: boolean;
  open: number;
  closed: number;
}

interface GitLabPullRequestCounts {
  available: boolean;
  open: number;
  merged: number | null;
  closed: number | null;
}

async function fetchGitLabCommitsCount(
  baseUrl: string,
  headers: Record<string, string>,
  fallback: number | null = null
): Promise<number | null> {
  try {
    const response = await fetchWithCorsFallback(
      `${baseUrl}/repository/commits?per_page=1`,
      { headers }
    );
    if (!response?.ok) return fallback;

    const total = readTotalCount(response);
    if (total !== null) return total;

    const items = await readJsonArray(response);
    if (items.length === 0) return 0;
    return fallback;
  } catch {
    return fallback;
  }
}

async function fetchGitLabFirstCommit(
  baseUrl: string,
  headers: Record<string, string>,
  commitsCount: number | null,
  webUrl: string
): Promise<FirstCommitInfo | null> {
  if (commitsCount === null || commitsCount <= 0) return null;

  try {
    const response = await fetchWithCorsFallback(
      `${baseUrl}/repository/commits?per_page=1&page=${commitsCount}`,
      { headers }
    );
    if (!response?.ok) return null;

    const body = await response.json();
    if (!Array.isArray(body) || body.length === 0) return null;

    const commit = body[0] as GitLabCommit;
    const date = commit.committed_date || commit.authored_date || commit.created_at;
    const url =
      commit.web_url ||
      (commit.id ? `${webUrl}/-/commit/${commit.id}` : undefined);

    return date || url ? { date, url } : null;
  } catch {
    return null;
  }
}

async function fetchGitLabIssueCounts(
  baseUrl: string,
  headers: Record<string, string>
): Promise<GitLabIssueCounts> {
  const [open, closed] = await Promise.all([
    fetchGitLabCount(`${baseUrl}/issues?state=opened&per_page=1&scope=all`, headers),
    fetchGitLabCount(`${baseUrl}/issues?state=closed&per_page=1&scope=all`, headers),
  ]);

  if (open === null || closed === null) {
    return { available: false, open: 0, closed: 0 };
  }

  return { available: true, open, closed };
}

async function fetchGitLabPullRequestCounts(
  baseUrl: string,
  headers: Record<string, string>
): Promise<GitLabPullRequestCounts> {
  const [open, merged, closed] = await Promise.all([
    fetchGitLabCount(`${baseUrl}/merge_requests?state=opened&per_page=1&scope=all`, headers),
    fetchGitLabCount(`${baseUrl}/merge_requests?state=merged&per_page=1&scope=all`, headers),
    fetchGitLabCount(`${baseUrl}/merge_requests?state=closed&per_page=1&scope=all`, headers),
  ]);

  if (open === null || closed === null) {
    return { available: false, open: 0, merged: null, closed: null };
  }

  return { available: true, open, merged, closed };
}

function buildGitLabMetrics(
  issues: GitLabIssueCounts,
  prs: GitLabPullRequestCounts
): IssueMetrics {
  const prMergeRate =
    prs.merged === null || prs.closed === null
      ? null
      : roundRate(prs.merged, prs.open + prs.merged + prs.closed);

  return buildIssueMetrics({
    issuesOpen: issues.open,
    issuesClosed: issues.closed,
    prsOpen: prs.open,
    prsMerged: prs.merged,
    prsClosed: prs.closed,
    prMergeRate,
  });
}

async function fetchGitLabIssueMetrics(
  baseUrl: string,
  headers: Record<string, string>,
  state: IssueStateFlags
): Promise<IssueMetricsResult> {
  const issuesDisabled = state.issuesDisabled === true;
  const prsDisabled = state.prsDisabled === true;

  if (issuesDisabled && prsDisabled) {
    return unavailableIssueMetrics(true, true);
  }

  const issues = issuesDisabled
    ? { available: true, open: 0, closed: 0 }
    : await fetchGitLabIssueCounts(baseUrl, headers);
  const prs = prsDisabled
    ? { available: true, open: 0, merged: 0, closed: 0 }
    : await fetchGitLabPullRequestCounts(baseUrl, headers);

  if (!issues.available && !prs.available) {
    return unavailableIssueMetrics(issuesDisabled, prsDisabled);
  }

  return {
    isAvailable: true,
    metrics: buildGitLabMetrics(issues, prs),
    issuesDisabled,
    prsDisabled,
  };
}

function buildGitLabArchiveUrl(
  host: string,
  pathWithNamespace: string,
  branch: string,
  repo: string
): string {
  return `https://${host}/${pathWithNamespace}/-/archive/${branch}/${repo}-${branch}.zip`;
}

function looksLikeLanguagePercentages(
  languages: Record<string, number>,
  total: number
): boolean {
  const values = Object.values(languages).filter((value) => Number.isFinite(value) && value > 0);
  return (
    values.length > 0 &&
    Math.abs(total - 100) <= 5 &&
    values.every((value) => value <= 100)
  );
}

async function fetchArchiveSizeKb(
  archiveUrl: string,
  headers: Record<string, string>
): Promise<number | null> {
  try {
    const response = await fetchWithCorsFallback(archiveUrl, { method: 'HEAD', headers });
    if (!response.ok) {
      return null;
    }

    const contentLength = response.headers.get('content-length');
    if (!contentLength) {
      return null;
    }

    const bytes = Number(contentLength);
    return Number.isFinite(bytes) && bytes > 0 ? bytes / 1024 : null;
  } catch {
    return null;
  }
}

export class GitLabDriver implements PlatformDriver {
  readonly platform = 'gitlab' as const;

  async fetchRepo(
    owner: string,
    repo: string,
    tokenOverride?: string,
    customHost?: string
  ): Promise<RepoData> {
    const token = tokenOverride !== undefined ? tokenOverride : getEffectiveGitLabToken();
    const headers = getGitLabHeaders(token);
    const host = normalizeHost(customHost);

    const target = `${owner}/${repo}`;
    const encodedPath = encodeURIComponent(target);
    const baseUrl = `https://${host}/api/v4/projects/${encodedPath}`;

    try {
      const projectRes = await fetchWithCorsFallback(`${baseUrl}?statistics=true`, { headers });

      if (!projectRes.ok) {
        if (projectRes.status === 401) {
          setStoredGitLabToken(null);
          throw new PlatformApiError(
            'gitlab',
            'GitLab token invalid or expired. It was removed from the Vault.',
            401
          );
        }
        if (projectRes.status === 404) {
          throw new PlatformApiError(
            'gitlab',
            `Repository "${owner}/${repo}" was not found or is private.`,
            404
          );
        }
        if (projectRes.status === 403) {
          throw new PlatformApiError(
            'gitlab',
            'This GitLab repository is private or requires explicit access.',
            403
          );
        }
        if (projectRes.status === 429) {
          throw new PlatformApiError(
            'gitlab',
            'GitLab API rate limit exceeded. Add a GitLab token in the Vault to continue.',
            429,
            { isRateLimit: true }
          );
        }

        throw new PlatformApiError(
          'gitlab',
          `GitLab API error (${projectRes.status}): ${projectRes.statusText}`,
          projectRes.status
        );
      }

      const project: GitLabProject = await projectRes.json();
      let languages: Record<string, number> = {};

      try {
        const languagesRes = await fetchWithCorsFallback(`${baseUrl}/languages`, { headers });
        if (languagesRes.ok) {
          languages = await languagesRes.json();
        }
      } catch {
        languages = {};
      }

      const pathWithNamespace = project.path_with_namespace || target;
      const repoName = project.path || repo;
      const branch = project.default_branch || 'main';
      const officialSizeBytes = project.statistics?.repository_size ?? 0;
      const totalLanguageBytes = Object.values(languages).reduce(
        (sum, bytes) => sum + (Number.isFinite(bytes) && bytes > 0 ? bytes : 0),
        0
      );
      const issuesDisabled = isGitLabIssuesDisabled(project);
      const prsDisabled = isGitLabPrsDisabled(project);
      const issues = issuesDisabled
        ? { available: true, open: 0, closed: 0 }
        : await fetchGitLabIssueCounts(baseUrl, headers);

      const archiveSizeKb =
        officialSizeBytes <= 0 && totalLanguageBytes <= 0
          ? await fetchArchiveSizeKb(
              buildGitLabArchiveUrl(host, pathWithNamespace, branch, repoName),
              headers
            )
          : null;

      const prs = prsDisabled
        ? { available: true, open: 0, merged: 0, closed: 0 }
        : await fetchGitLabPullRequestCounts(baseUrl, headers);
      const issueMetrics =
        !(issuesDisabled && prsDisabled) && (issues.available || prs.available)
          ? buildGitLabMetrics(issues, prs)
          : null;
      const openIssues = issuesDisabled
        ? 0
        : issueMetrics?.issuesOpen ?? (project.open_issues_count || 0);
      const commitsCount = await fetchGitLabCommitsCount(
        baseUrl,
        headers,
        project.statistics?.commit_count ?? null
      );
      const firstCommit = await fetchGitLabFirstCommit(
        baseUrl,
        headers,
        commitsCount,
        project.web_url || `https://${host}/${pathWithNamespace}`
      );

      return normalizeGitLabProject(
        project,
        languages,
        openIssues,
        issueMetrics,
        issuesDisabled,
        prsDisabled,
        owner,
        repo,
        host,
        archiveSizeKb,
        commitsCount,
        firstCommit
      );
    } catch (error) {
      if (error instanceof PlatformApiError) {
        throw error;
      }

      if (error instanceof CorsProxyError) {
        throw new PlatformApiError('gitlab', CORS_PROXY_FALLBACK_MESSAGE, 0, {
          isCorsBlocked: true,
        });
      }

      throw new PlatformApiError(
        'gitlab',
        'Network error. Please check your internet connection and try again.',
        0
      );
    }
  }

  async getIssuesAndPrs(
    owner: string,
    repo: string,
    tokenOverride?: string,
    customHost?: string,
    state?: IssueStateFlags
  ): Promise<IssueMetricsResult> {
    const host = normalizeHost(customHost);
    const token = tokenOverride !== undefined ? tokenOverride : getEffectiveGitLabToken();
    const headers = getGitLabHeaders(token);
    const baseUrl = `https://${host}/api/v4/projects/${encodeURIComponent(`${owner}/${repo}`)}`;

    if (state) {
      return fetchGitLabIssueMetrics(baseUrl, headers, state);
    }

    try {
      const response = await fetchWithCorsFallback(baseUrl, { headers });
      if (!response?.ok) {
        return { isAvailable: false, metrics: null, issuesDisabled: false, prsDisabled: false };
      }

      const project = (await response.json()) as GitLabProject;
      return fetchGitLabIssueMetrics(baseUrl, headers, {
        issuesDisabled: isGitLabIssuesDisabled(project),
        prsDisabled: isGitLabPrsDisabled(project),
      });
    } catch {
      return { isAvailable: false, metrics: null, issuesDisabled: false, prsDisabled: false };
    }
  }
}

function normalizeGitLabProject(
  project: GitLabProject,
  languages: Record<string, number>,
  openIssues: number,
  issueMetrics: IssueMetrics | null,
  issuesDisabled: boolean,
  prsDisabled: boolean,
  fallbackOwner: string,
  fallbackRepo: string,
  host: string,
  archiveSizeKb: number | null,
  commitsCount: number | null = null,
  firstCommit: FirstCommitInfo | null = null
): RepoData {
  const pathWithNamespace = project.path_with_namespace || `${fallbackOwner}/${fallbackRepo}`;
  const owner = project.namespace?.full_path || fallbackOwner;
  const repo = project.path || fallbackRepo;
  const branch = project.default_branch || 'main';
  const firstCommitMeta = buildFirstCommitMeta(
    firstCommit?.date || project.created_at,
    firstCommit?.url
  );
  const repositorySizeBytes = project.statistics?.repository_size || 0;
  const totalLanguageBytes = Object.values(languages).reduce(
    (sum, bytes) => sum + (Number.isFinite(bytes) && bytes > 0 ? bytes : 0),
    0
  );

  let sizeRawKb = repositorySizeBytes > 0 ? Math.round(repositorySizeBytes / 1024) : 0;
  let sizeSource: RepoSizeSource | undefined =
    repositorySizeBytes > 0 ? 'statistics' : undefined;
  let isEstimatedSourceSize = false;

  if (sizeRawKb <= 0 && totalLanguageBytes > 0) {
    // Real GitLab language responses are percentages, while the task's
    // fallback assumes byte counts. Treat a ~100 total as percentages and
    // convert it into a conservative source-size estimate.
    const estimatedBytes = looksLikeLanguagePercentages(languages, totalLanguageBytes)
      ? totalLanguageBytes * BYTES_PER_LANGUAGE_PERCENT_ESTIMATE
      : totalLanguageBytes;
    sizeRawKb = Math.max(1, Math.round(estimatedBytes / 1024));
    sizeSource = 'languages';
    isEstimatedSourceSize = true;
  }

  if (sizeRawKb <= 0 && archiveSizeKb && archiveSizeKb > 0) {
    sizeRawKb = Math.max(1, Math.round(archiveSizeKb));
    sizeSource = 'archive';
    isEstimatedSourceSize = true;
  }

  return {
    platform: 'gitlab',
    host,
    owner,
    repo,
    name: project.name || repo,
    description: project.description || '',
    isPrivate: project.visibility !== 'public',
    sizeRawKb,
    sizeSource,
    isEstimatedSourceSize,
    zipSnapshotSizeKb: archiveSizeKb && archiveSizeKb > 0 ? archiveSizeKb : undefined,
    stars: project.star_count || 0,
    forks: project.forks_count || 0,
    openIssues,
    commitsCount: commitsCount ?? undefined,
    ...firstCommitMeta,
    issueMetrics,
    issuesDisabled,
    prsDisabled,
    license:
      project.license?.spdx_identifier ||
      project.license?.name ||
      project.license?.nickname ||
      'No License',
    defaultBranch: branch,
    lastPushed: project.last_activity_at || '',
    languages,
    zipDownloadUrl: buildGitLabArchiveUrl(host, pathWithNamespace, branch, repo),
    shallowCloneUrl: `https://${host}/${pathWithNamespace}.git`,
    htmlUrl: project.web_url || `https://${host}/${pathWithNamespace}`,
    avatarUrl: project.avatar_url || project.namespace?.avatar_url || '',
    homepage: null,
    mirrorUrl: project.mirror_url || undefined,
    originalUrl: project.original_url || undefined,
  };
}
