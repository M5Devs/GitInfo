import { setStoredGitLabToken } from '../utils/auth';
import { CORS_PROXY_FALLBACK_MESSAGE, CorsProxyError, fetchWithCorsFallback } from './corsProxy';
import { getEffectiveGitLabToken } from './tokens';
import {
  PlatformApiError,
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
  last_activity_at: string;
  star_count: number;
  forks_count: number;
  open_issues_count: number;
  statistics?: {
    repository_size?: number;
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
      let openIssues = project.open_issues_count || 0;

      try {
        const languagesRes = await fetchWithCorsFallback(`${baseUrl}/languages`, { headers });
        if (languagesRes.ok) {
          languages = await languagesRes.json();
        }
      } catch {
        languages = {};
      }

      try {
        const issuesRes = await fetchWithCorsFallback(`${baseUrl}/issues_statistics?scope=all`, { headers });
        if (issuesRes.ok) {
          const issueStats = await issuesRes.json();
          const opened = issueStats?.statistics?.counts?.opened;
          if (typeof opened === 'number') {
            openIssues = opened;
          }
        }
      } catch {
        // Keep the project's own count when statistics are unavailable.
      }

      const pathWithNamespace = project.path_with_namespace || target;
      const repoName = project.path || repo;
      const branch = project.default_branch || 'main';
      const officialSizeBytes = project.statistics?.repository_size ?? 0;
      const totalLanguageBytes = Object.values(languages).reduce(
        (sum, bytes) => sum + (Number.isFinite(bytes) && bytes > 0 ? bytes : 0),
        0
      );
      const archiveSizeKb =
        officialSizeBytes <= 0 && totalLanguageBytes <= 0
          ? await fetchArchiveSizeKb(
              buildGitLabArchiveUrl(host, pathWithNamespace, branch, repoName),
              headers
            )
          : null;

      return normalizeGitLabProject(
        project,
        languages,
        openIssues,
        owner,
        repo,
        host,
        archiveSizeKb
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
}

function normalizeGitLabProject(
  project: GitLabProject,
  languages: Record<string, number>,
  openIssues: number,
  fallbackOwner: string,
  fallbackRepo: string,
  host: string,
  archiveSizeKb: number | null
): RepoData {
  const pathWithNamespace = project.path_with_namespace || `${fallbackOwner}/${fallbackRepo}`;
  const owner = project.namespace?.full_path || fallbackOwner;
  const repo = project.path || fallbackRepo;
  const branch = project.default_branch || 'main';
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
  };
}
