import { setStoredGiteaToken } from '../utils/auth';
import { buildFirstCommitMeta, type FirstCommitInfo } from '../utils/projectAge';
import {
  buildIssueMetrics,
  countMergedPullRequests,
  readJsonArray,
  readTotalCount,
  unavailableIssueMetrics,
} from './issueMetrics';
import { getEffectiveGiteaToken } from './tokens';
import {
  PlatformApiError,
  type IssueMetrics,
  type IssueMetricsResult,
  type IssueStateFlags,
  type PlatformDriver,
  type RepoData,
} from './types';

interface GiteaLicense {
  name?: string;
  spdx_id?: string;
}

interface GiteaRepository {
  name: string;
  full_name?: string;
  description: string | null;
  private: boolean;
  size: number;
  stars_count: number;
  forks_count: number;
  watchers_count?: number;
  open_issues_count: number;
  has_issues?: boolean;
  has_pull_requests?: boolean;
  default_branch: string;
  created_at?: string;
  updated_at: string;
  html_url: string;
  website?: string;
  avatar_url?: string;
  mirror_url?: string | null;
  original_url?: string | null;
  licenses?: string[] | null;
  license?: string | GiteaLicense | null;
  owner?: {
    login?: string;
    username?: string;
    avatar_url?: string;
  };
}

interface GiteaCommit {
  id?: string;
  sha?: string;
  html_url?: string;
  created?: string;
  timestamp?: string;
  commit?: {
    author?: { date?: string };
    committer?: { date?: string };
  };
}

function normalizeHost(customHost?: string, fallback = 'gitea.com'): string {
  const value = customHost?.trim().replace(/^https?:\/\//i, '').replace(/\/+$/g, '');
  return value || fallback;
}

async function fetchGiteaCount(
  url: string,
  headers: Record<string, string>,
  pageSize = 1
): Promise<number | null> {
  try {
    const response = await fetch(url, { headers });
    if (!response?.ok) return null;

    const total = readTotalCount(response);
    if (total !== null) return total;

    const items = await readJsonArray(response);
    return items.length < pageSize ? items.length : null;
  } catch {
    return null;
  }
}

async function fetchGiteaCommitsCount(
  baseUrl: string,
  headers: Record<string, string>
): Promise<number | null> {
  try {
    const response = await fetch(`${baseUrl}/commits?limit=1`, { headers });
    if (!response?.ok) return null;

    const total = readTotalCount(response);
    if (total !== null) return total;

    const items = await readJsonArray(response);
    return items.length === 0 ? 0 : null;
  } catch {
    return null;
  }
}

async function fetchGiteaFirstCommit(
  baseUrl: string,
  headers: Record<string, string>,
  commitsCount: number | null,
  webUrl: string
): Promise<FirstCommitInfo | null> {
  if (commitsCount === null || commitsCount <= 0) return null;

  try {
    const response = await fetch(`${baseUrl}/commits?limit=1&page=${commitsCount}`, {
      headers,
    });
    if (!response?.ok) return null;

    const body = await response.json();
    if (!Array.isArray(body) || body.length === 0) return null;

    const commit = body[0] as GiteaCommit;
    const date =
      commit.commit?.author?.date ||
      commit.commit?.committer?.date ||
      commit.created ||
      commit.timestamp;
    const sha = commit.sha || commit.id;
    const url = commit.html_url || (sha ? `${webUrl}/commit/${sha}` : undefined);

    return date || url ? { date, url } : null;
  } catch {
    return null;
  }
}

async function fetchGiteaIssueMetrics(
  baseUrl: string,
  headers: Record<string, string>,
  state: IssueStateFlags
): Promise<IssueMetricsResult> {
  const issuesDisabled = state.issuesDisabled === true;
  const prsDisabled = state.prsDisabled === true;

  if (issuesDisabled && prsDisabled) {
    return unavailableIssueMetrics(true, true);
  }

  const [issuesOpen, issuesClosed, prsOpen, prsClosed] = await Promise.all([
    issuesDisabled
      ? Promise.resolve(0)
      : fetchGiteaCount(`${baseUrl}/issues?type=issues&state=open&limit=1`, headers),
    issuesDisabled
      ? Promise.resolve(0)
      : fetchGiteaCount(`${baseUrl}/issues?type=issues&state=closed&limit=1`, headers),
    prsDisabled
      ? Promise.resolve(0)
      : fetchGiteaCount(`${baseUrl}/pulls?state=open&limit=1`, headers),
    prsDisabled
      ? Promise.resolve(0)
      : fetchGiteaCount(`${baseUrl}/pulls?state=closed&limit=1`, headers),
  ]);

  const issuesAvailable =
    issuesDisabled || (issuesOpen !== null && issuesClosed !== null);
  const prsAvailable = prsDisabled || (prsOpen !== null && prsClosed !== null);

  if (!issuesAvailable && !prsAvailable) {
    return unavailableIssueMetrics(issuesDisabled, prsDisabled);
  }

  let prsMerged: number | null = prsDisabled ? 0 : null;
  if (!prsDisabled && prsClosed !== null) {
    prsMerged = await countMergedPullRequests(
      (page, limit) => fetch(`${baseUrl}/pulls?state=closed&limit=${limit}&page=${page}`, { headers }),
      prsClosed,
      50,
      1
    );
  }

  let closedWithoutMerged: number | null = 0;
  if (!prsDisabled) {
    closedWithoutMerged =
      prsClosed === null || prsMerged === null
        ? null
        : Math.max(0, prsClosed - prsMerged);
  }

  return {
    isAvailable: true,
    metrics: buildIssueMetrics({
      issuesOpen: issuesOpen ?? 0,
      issuesClosed: issuesClosed ?? 0,
      prsOpen: prsOpen ?? 0,
      prsMerged,
      prsClosed: closedWithoutMerged,
    }),
    issuesDisabled,
    prsDisabled,
  };
}

export class GiteaDriver implements PlatformDriver {
  readonly platform = 'gitea' as const;

  async fetchRepo(
    owner: string,
    repo: string,
    tokenOverride?: string,
    customHost?: string
  ): Promise<RepoData> {
    const token = tokenOverride !== undefined ? tokenOverride : getEffectiveGiteaToken();
    const host = normalizeHost(customHost);
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    if (token) {
      headers.Authorization = `token ${token.trim()}`;
    }

    const baseUrl = `https://${host}/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

    try {
      const repoRes = await fetch(baseUrl, { headers });

      if (!repoRes.ok) {
        if (repoRes.status === 401) {
          setStoredGiteaToken(null);
          throw new PlatformApiError(
            'gitea',
            'Gitea token invalid or expired. It was removed from the Vault.',
            401
          );
        }
        if (repoRes.status === 404) {
          throw new PlatformApiError(
            'gitea',
            `Repository "${owner}/${repo}" was not found or is private.`,
            404
          );
        }
        if (repoRes.status === 403) {
          throw new PlatformApiError(
            'gitea',
            'This Gitea repository is private or requires explicit access.',
            403
          );
        }
        if (repoRes.status === 429) {
          throw new PlatformApiError(
            'gitea',
            'Gitea API rate limit exceeded. Add a Gitea token in the Vault to continue.',
            429,
            { isRateLimit: true }
          );
        }

        throw new PlatformApiError(
          'gitea',
          `Gitea API error (${repoRes.status}): ${repoRes.statusText}`,
          repoRes.status
        );
      }

      const repository: GiteaRepository = await repoRes.json();
      let languages: Record<string, number> = {};

      try {
        const languagesRes = await fetch(`${baseUrl}/languages`, { headers });
        if (languagesRes.ok) {
          languages = await languagesRes.json();
        }
      } catch {
        languages = {};
      }

      const issuesDisabled = repository.has_issues === false;
      const prsDisabled = repository.has_pull_requests === false;
      const issueResult = await fetchGiteaIssueMetrics(baseUrl, headers, {
        issuesDisabled,
        prsDisabled,
      });
      const issueMetrics = issueResult.isAvailable ? issueResult.metrics : null;
      const commitsCount = await fetchGiteaCommitsCount(baseUrl, headers);
      const firstCommit = await fetchGiteaFirstCommit(
        baseUrl,
        headers,
        commitsCount,
        repository.html_url || `https://${host}/${owner}/${repo}`
      );

      return normalizeGiteaRepository(
        repository,
        languages,
        issueMetrics,
        issuesDisabled,
        prsDisabled,
        owner,
        repo,
        host,
        commitsCount,
        firstCommit
      );
    } catch (error) {
      if (error instanceof PlatformApiError) {
        throw error;
      }

      throw new PlatformApiError(
        'gitea',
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
    const token = tokenOverride !== undefined ? tokenOverride : getEffectiveGiteaToken();
    const host = normalizeHost(customHost);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `token ${token.trim()}`;
    const baseUrl = `https://${host}/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

    if (state) {
      return fetchGiteaIssueMetrics(baseUrl, headers, state);
    }

    try {
      const response = await fetch(baseUrl, { headers });
      if (!response?.ok) {
        return { isAvailable: false, metrics: null, issuesDisabled: false, prsDisabled: false };
      }

      const repository = (await response.json()) as GiteaRepository;
      return fetchGiteaIssueMetrics(baseUrl, headers, {
        issuesDisabled: repository.has_issues === false,
        prsDisabled: repository.has_pull_requests === false,
      });
    } catch {
      return { isAvailable: false, metrics: null, issuesDisabled: false, prsDisabled: false };
    }
  }
}

function resolveLicense(repository: GiteaRepository): string {
  if (Array.isArray(repository.licenses) && repository.licenses.length > 0) {
    return repository.licenses[0];
  }

  if (typeof repository.license === 'string' && repository.license) {
    return repository.license;
  }

  if (repository.license && typeof repository.license === 'object') {
    return repository.license.spdx_id || repository.license.name || 'No License';
  }

  return 'No License';
}

function normalizeGiteaRepository(
  repository: GiteaRepository,
  languages: Record<string, number>,
  issueMetrics: IssueMetrics | null,
  issuesDisabled: boolean,
  prsDisabled: boolean,
  fallbackOwner: string,
  fallbackRepo: string,
  host: string,
  commitsCount: number | null = null,
  firstCommit: FirstCommitInfo | null = null
): RepoData {
  const owner = repository.owner?.login || repository.owner?.username || fallbackOwner;
  const repo = repository.name || fallbackRepo;
  const branch = repository.default_branch || 'main';
  const firstCommitMeta = buildFirstCommitMeta(
    firstCommit?.date || repository.created_at,
    firstCommit?.url
  );

  return {
    platform: 'gitea',
    host,
    owner,
    repo,
    name: repo,
    description: repository.description || '',
    isPrivate: repository.private === true,
    sizeRawKb: repository.size || 0,
    stars: repository.stars_count || 0,
    forks: repository.forks_count || 0,
    openIssues: issuesDisabled ? 0 : issueMetrics?.issuesOpen ?? repository.open_issues_count ?? 0,
    commitsCount: commitsCount ?? undefined,
    ...firstCommitMeta,
    issueMetrics,
    issuesDisabled,
    prsDisabled,
    watchers: repository.watchers_count,
    license: resolveLicense(repository),
    defaultBranch: branch,
    lastPushed: repository.updated_at || '',
    languages,
    zipDownloadUrl: `https://${host}/${owner}/${repo}/archive/${branch}.zip`,
    shallowCloneUrl: `https://${host}/${owner}/${repo}.git`,
    htmlUrl: repository.html_url || `https://${host}/${owner}/${repo}`,
    avatarUrl: repository.owner?.avatar_url || repository.avatar_url || '',
    homepage: repository.website || null,
    mirrorUrl: repository.mirror_url || undefined,
    originalUrl: repository.original_url || undefined,
  };
}
