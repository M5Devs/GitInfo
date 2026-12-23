import { clearGitHubSession } from '../utils/auth';
import { buildFirstCommitMeta, type FirstCommitInfo } from '../utils/projectAge';
import { getEffectiveGitHubToken } from './tokens';
import {
  PlatformApiError,
  type IssueMetrics,
  type IssueMetricsResult,
  type IssueStateFlags,
  type PlatformDriver,
  type RepoData,
} from './types';

export {
  getEffectiveGitHubToken,
  getEffectiveGitLabToken,
  getEffectiveCodebergToken,
  getEffectiveGiteaToken,
} from './tokens';

export { getStoredPat, setStoredPat, PAT_STORAGE_KEY } from '../utils/auth';

export interface GitHubRepoData {
  id: number;
  name: string;
  full_name: string;
  owner: {
    login: string;
    avatar_url: string;
    html_url: string;
  };
  html_url: string;
  description: string | null;
  homepage: string | null;
  private: boolean;
  size: number;
  stargazers_count: number;
  watchers_count: number;
  forks_count: number;
  open_issues_count: number;
  has_issues?: boolean;
  language: string | null;
  license: {
    key: string;
    name: string;
    spdx_id: string | null;
  } | null;
  default_branch: string;
  pushed_at: string;
  created_at: string;
  updated_at: string;
  subscribers_count?: number;
  network_count?: number;
  mirror_url?: string | null;
  original_url?: string | null;
}

export type GitHubLanguagesData = Record<string, number>;

export interface GitHubIssueActivity {
  number: number;
  title: string;
  html_url: string;
  state: 'open' | 'closed';
  created_at: string;
  closed_at?: string | null;
  user?: { login: string; avatar_url: string } | null;
  pull_request?: { merged_at?: string | null } | null;
}

export interface GitHubTreeEntry {
  path: string;
  mode: string;
  type: 'blob' | 'tree' | 'commit';
  sha: string;
  size?: number;
  url: string;
}

export interface GitHubTreeResponse {
  sha: string;
  url: string;
  tree: GitHubTreeEntry[];
  truncated: boolean;
}

interface GitHubCommitSummary {
  sha?: string;
  html_url?: string;
  commit?: {
    author?: { date?: string };
    committer?: { date?: string };
  };
}

interface GitHubRepoResponse {
  repo: GitHubRepoData;
  languages: GitHubLanguagesData;
  issueMetrics: IssueMetrics | null;
  commitsCount: number | null;
  firstCommit: FirstCommitInfo | null;
}

export interface RateLimitStatus {
  limit: number;
  remaining: number;
  resetUnix: number;
  used: number;
}

export class GitHubApiError extends PlatformApiError {
  constructor(message: string, status: number, options: { isRateLimit?: boolean } = {}) {
    super('github', message, status, options);
    this.name = 'GitHubApiError';
  }
}

export class GitHubDriver implements PlatformDriver {
  readonly platform = 'github' as const;

  async fetchRepo(owner: string, repo: string, tokenOverride?: string): Promise<RepoData> {
    const raw = await fetchGitHubRepo(owner, repo, tokenOverride);
    return normalizeGitHubRepo(
      raw.repo,
      raw.languages,
      owner,
      repo,
      raw.issueMetrics,
      raw.commitsCount,
      raw.firstCommit
    );
  }

  async getIssuesAndPrs(
    owner: string,
    repo: string,
    tokenOverride?: string,
    _customHost?: string,
    state?: IssueStateFlags
  ): Promise<IssueMetricsResult> {
    const token = resolveGitHubToken(tokenOverride);
    let issuesDisabled = state?.issuesDisabled === true;

    if (!state) {
      const res = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
        { headers: githubHeaders(token ?? undefined) },
      );

      if (!res.ok) {
        return { isAvailable: false, metrics: null, issuesDisabled: false, prsDisabled: false };
      }

      const data = (await res.json()) as GitHubRepoData;
      issuesDisabled = data.has_issues === false;
    }

    if (issuesDisabled) {
      return { isAvailable: false, metrics: null, issuesDisabled: true, prsDisabled: false };
    }

    const metrics = await fetchGitHubIssueMetrics(owner, repo, token ?? undefined);
    return { isAvailable: true, metrics, issuesDisabled: false, prsDisabled: false };
  }
}

function normalizeGitHubRepo(
  repoData: GitHubRepoData,
  languages: GitHubLanguagesData,
  fallbackOwner: string,
  fallbackRepo: string,
  issueMetrics: IssueMetrics | null = null,
  commitsCount: number | null = null,
  firstCommit: FirstCommitInfo | null = null
): RepoData {
  const owner = repoData.owner?.login || fallbackOwner;
  const repo = repoData.name || fallbackRepo;
  const branch = repoData.default_branch || 'main';
  const issuesDisabled = repoData.has_issues === false;
  const firstCommitMeta = buildFirstCommitMeta(
    firstCommit?.date || repoData.created_at,
    firstCommit?.url
  );

  return {
    platform: 'github',
    owner,
    repo,
    name: repoData.name || repo,
    description: repoData.description || '',
    isPrivate: repoData.private === true,
    sizeRawKb: repoData.size || 0,
    stars: repoData.stargazers_count || 0,
    forks: repoData.forks_count || 0,
    openIssues: issuesDisabled ? 0 : repoData.open_issues_count || 0,
    commitsCount: commitsCount ?? undefined,
    ...firstCommitMeta,
    issueMetrics,
    issuesDisabled,
    watchers: repoData.subscribers_count ?? repoData.watchers_count,
    license: repoData.license?.spdx_id || repoData.license?.name || 'No License',
    defaultBranch: branch,
    lastPushed: repoData.pushed_at || '',
    languages,
    zipDownloadUrl: `https://github.com/${owner}/${repo}/archive/refs/heads/${branch}.zip`,
    shallowCloneUrl: `https://github.com/${owner}/${repo}.git`,
    htmlUrl: repoData.html_url || `https://github.com/${owner}/${repo}`,
    avatarUrl: repoData.owner?.avatar_url || '',
    homepage: repoData.homepage || null,
    mirrorUrl: repoData.mirror_url || undefined,
    originalUrl: repoData.original_url || undefined,
  };
}

export async function fetchRateLimit(customToken?: string): Promise<RateLimitStatus> {
  const token = customToken !== undefined ? customToken : getEffectiveGitHubToken();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json',
  };

  if (token) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }

  const res = await fetch('https://api.github.com/rate_limit', { headers });

  if (!res.ok) {
    if (res.status === 401) {
      clearGitHubSession();
    }
    throw new GitHubApiError(`Failed to fetch rate limit (${res.status})`, res.status);
  }

  const data = await res.json();
  const core = data.resources?.core || { limit: token ? 5000 : 60, remaining: token ? 5000 : 60, reset: Math.floor(Date.now() / 1000) + 3600, used: 0 };

  return {
    limit: core.limit,
    remaining: core.remaining,
    resetUnix: core.reset,
    used: core.used || (core.limit - core.remaining),
  };
}

/**
 * Best-effort check for private repository access on a manual token.
 *
 * Classic PATs expose granted scopes via X-OAuth-Scopes. Fine-grained tokens
 * generally do not expose their granted permissions on /user, so a false
 * result does not necessarily mean the token lacks private access.
 */
export async function detectPrivateRepoScope(token: string): Promise<boolean> {
  if (!token || !token.trim()) return false;

  try {
    const res = await fetch('https://api.github.com/user', {
      headers: {
        Accept: 'application/vnd.github.v3+json',
        Authorization: `Bearer ${token.trim()}`,
      },
    });

    if (!res.ok) return false;

    const classicScopes = res.headers.get('x-oauth-scopes') || '';
    if (classicScopes.split(/[,\s]+/).includes('repo')) return true;

    const acceptedPermissions = res.headers.get('x-accepted-github-permissions') || '';
    return /(^|[;\s])contents\s*[=:]\s*(read|write)/i.test(acceptedPermissions);
  } catch {
    return false;
  }
}

function githubHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json',
  };
  if (token && token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

function resolveGitHubToken(customToken?: string): string | null {
  return customToken !== undefined ? customToken : getEffectiveGitHubToken();
}

function roundRate(numerator: number, denominator: number): number | null {
  if (!denominator) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

async function searchIssueCount(query: string, token?: string): Promise<number> {
  const res = await fetch(
    `https://api.github.com/search/issues?q=${encodeURIComponent(query)}&per_page=1`,
    { headers: githubHeaders(token) },
  );

  if (!res.ok) {
    throw new GitHubApiError(`GitHub issue search failed (${res.status})`, res.status, {
      isRateLimit: res.status === 403 || res.status === 429,
    });
  }

  const data = await res.json();
  return Number(data.total_count || 0);
}

export async function fetchGitHubIssueMetrics(
  owner: string,
  repo: string,
  customToken?: string,
): Promise<IssueMetrics> {
  const token = resolveGitHubToken(customToken);
  const base = `repo:${owner}/${repo}`;

  const [issuesOpen, issuesClosed, prsOpen, prsMerged, prsClosedTotal] = await Promise.all([
    searchIssueCount(`${base} is:issue state:open`, token ?? undefined),
    searchIssueCount(`${base} is:issue state:closed`, token ?? undefined),
    searchIssueCount(`${base} is:pr state:open`, token ?? undefined),
    searchIssueCount(`${base} is:pr is:merged`, token ?? undefined),
    searchIssueCount(`${base} is:pr state:closed`, token ?? undefined),
  ]);

  const prsClosed = Math.max(0, prsClosedTotal - prsMerged);
  const totalIssues = issuesOpen + issuesClosed;
  const totalClosedPrs = prsMerged + prsClosed;

  return {
    issuesOpen,
    issuesClosed,
    prsOpen,
    prsMerged,
    prsClosed,
    issueClosureRate: roundRate(issuesClosed, totalIssues),
    prMergeRate: roundRate(prsMerged, totalClosedPrs),
  };
}

async function searchIssueActivity(
  query: string,
  limit: number,
  token?: string,
): Promise<GitHubIssueActivity[]> {
  const perPage = Math.max(1, Math.min(10, limit));
  const res = await fetch(
    `https://api.github.com/search/issues?q=${encodeURIComponent(
      query,
    )}&sort=updated&order=desc&per_page=${perPage}`,
    { headers: githubHeaders(token) },
  );

  if (!res.ok) {
    throw new GitHubApiError(`GitHub issue search failed (${res.status})`, res.status, {
      isRateLimit: res.status === 403 || res.status === 429,
    });
  }

  const data = await res.json();
  return Array.isArray(data.items) ? (data.items as GitHubIssueActivity[]) : [];
}

export async function fetchRecentClosedIssues(
  owner: string,
  repo: string,
  limit = 5,
  customToken?: string,
): Promise<GitHubIssueActivity[]> {
  return searchIssueActivity(
    `repo:${owner}/${repo} is:issue state:closed`,
    limit,
    resolveGitHubToken(customToken) ?? undefined,
  );
}

export async function fetchRecentMergedPullRequests(
  owner: string,
  repo: string,
  limit = 5,
  customToken?: string,
): Promise<GitHubIssueActivity[]> {
  return searchIssueActivity(
    `repo:${owner}/${repo} is:pr is:merged`,
    limit,
    resolveGitHubToken(customToken) ?? undefined,
  );
}

export async function fetchGitHubTree(
  owner: string,
  repo: string,
  branch: string,
  customToken?: string,
): Promise<GitHubTreeResponse> {
  const token = resolveGitHubToken(customToken);
  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo,
    )}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers: githubHeaders(token ?? undefined) },
  );

  if (!res.ok) {
    if (res.status === 401) {
      clearGitHubSession();
    }
    throw new GitHubApiError(`Unable to load repository tree (${res.status})`, res.status, {
      isRateLimit: res.status === 403 || res.status === 429,
    });
  }

  return (await res.json()) as GitHubTreeResponse;
}

export function parseGitHubLastPage(linkHeader: string | null | undefined): number | null {
  if (!linkHeader) return null;

  const lastLink = linkHeader
    .split(',')
    .map((part) => part.trim())
    .find((part) => /rel="?last"?/i.test(part));
  const match = lastLink?.match(/[?&]page=(\d+)/);
  if (!match) return null;

  const page = Number(match[1]);
  return Number.isFinite(page) && page >= 0 ? page : null;
}

async function fetchGitHubCommitsCount(
  owner: string,
  repo: string,
  headers: Record<string, string>
): Promise<number | null> {
  try {
    const response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
        repo
      )}/commits?per_page=1`,
      { headers }
    );

    if (!response) return null;
    if (response.status === 409) return 0;
    if (!response.ok) return null;

    const fromLink = parseGitHubLastPage(response.headers?.get?.('Link'));
    if (fromLink !== null) return fromLink;

    if (typeof response.json === 'function') {
      const body = await response.json();
      if (Array.isArray(body)) return body.length > 0 ? 1 : 0;
    }

    return null;
  } catch {
    return null;
  }
}

async function fetchGitHubFirstCommit(
  owner: string,
  repo: string,
  headers: Record<string, string>,
  commitsCount: number | null
): Promise<FirstCommitInfo | null> {
  if (commitsCount === null || commitsCount <= 0) return null;

  try {
    const response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
        repo
      )}/commits?per_page=1&page=${commitsCount}`,
      { headers }
    );
    if (!response?.ok) return null;

    const body = await response.json();
    if (!Array.isArray(body) || body.length === 0) return null;

    const commit = body[0] as GitHubCommitSummary;
    const date = commit.commit?.author?.date || commit.commit?.committer?.date;
    const url = commit.html_url || (commit.sha
      ? `https://github.com/${owner}/${repo}/commit/${commit.sha}`
      : undefined);

    return date || url ? { date, url } : null;
  } catch {
    return null;
  }
}

async function fetchGitHubRepo(owner: string, repo: string, customPat?: string): Promise<GitHubRepoResponse> {
  const pat = customPat !== undefined ? customPat : getEffectiveGitHubToken();

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json',
  };

  if (pat) {
    headers.Authorization = `Bearer ${pat.trim()}`;
  }

  const baseUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  try {
    const [repoRes, languagesRes] = await Promise.all([
      fetch(baseUrl, { headers }),
      fetch(`${baseUrl}/languages`, { headers }),
    ]);

    if (!repoRes.ok) {
      if (repoRes.status === 401) {
        clearGitHubSession();
        throw new GitHubApiError('Authentication token invalid or expired. Signed out.', 401);
      } else if (repoRes.status === 404) {
        throw new GitHubApiError(
          `Repository "${owner}/${repo}" was not found or is private.`,
          404
        );
      } else if (repoRes.status === 403 || repoRes.status === 429) {
        const rateLimitRemaining = repoRes.headers.get('x-ratelimit-remaining');
        let apiMessage = '';
        try {
          const body = await repoRes.json();
          apiMessage = typeof body?.message === 'string' ? body.message : '';
        } catch {
          // Body may be empty or unparseable
        }

        const isRateLimit = rateLimitRemaining === '0' || /rate limit/i.test(apiMessage);
        if (isRateLimit) {
          throw new GitHubApiError(
            'GitHub API rate limit exceeded. Please sign in with GitHub to continue.',
            repoRes.status,
            { isRateLimit: true }
          );
        }

        if (repoRes.status === 403) {
          throw new GitHubApiError(
            'This repository is private or requires explicit organization access.',
            403
          );
        }

        throw new GitHubApiError(
          `GitHub API error (${repoRes.status}): ${repoRes.statusText}`,
          repoRes.status
        );
      } else {
        throw new GitHubApiError(
          `GitHub API error (${repoRes.status}): ${repoRes.statusText}`,
          repoRes.status
        );
      }
    }

    const repoData: GitHubRepoData = await repoRes.json();
    let languagesData: GitHubLanguagesData = {};

    if (languagesRes.ok) {
      languagesData = await languagesRes.json();
    }

    const canonicalOwner = repoData.owner?.login || owner;
    const canonicalRepo = repoData.name || repo;
    const issueMetrics =
      repoData.has_issues === false
        ? null
        : await fetchGitHubIssueMetrics(
            canonicalOwner,
            canonicalRepo,
            pat ?? undefined,
          ).catch(() => null);
    const commitsCount = await fetchGitHubCommitsCount(canonicalOwner, canonicalRepo, headers);
    const firstCommit = await fetchGitHubFirstCommit(
      canonicalOwner,
      canonicalRepo,
      headers,
      commitsCount
    );

    return {
      repo: repoData,
      languages: languagesData,
      issueMetrics,
      commitsCount,
      firstCommit,
    };
  } catch (error) {
    if (error instanceof GitHubApiError) {
      throw error;
    }

    throw new GitHubApiError(
      'Network error. Please check your internet connection and try again.',
      0
    );
  }
}

export async function fetchRepoDetails(
  owner: string,
  repo: string,
  customPat?: string
): Promise<RepoData> {
  return new GitHubDriver().fetchRepo(owner, repo, customPat);
}

export async function checkUserStarredRepo(
  owner: string,
  repo: string,
  customToken?: string
): Promise<boolean | null> {
  const token = customToken !== undefined ? customToken : getEffectiveGitHubToken();
  if (!token) return false;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json',
    Authorization: `Bearer ${token.trim()}`,
  };

  try {
    const res = await fetch(`https://api.github.com/user/starred/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
      headers,
    });

    if (res.status === 401) {
      clearGitHubSession();
      return false;
    }

    if (res.status === 204) {
      return true;
    }

    if (res.status === 404) {
      return false;
    }

    // Other non-401/404 API error -> return null so caller preserves cached status
    return null;
  } catch {
    // Network error -> return null so caller preserves cached status
    return null;
  }
}

export async function checkUserSponsoringAccount(
  account: string,
  customToken?: string
): Promise<boolean | null> {
  const token = customToken !== undefined ? customToken : getEffectiveGitHubToken();
  if (!token) return false;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token.trim()}`,
  };

  const query = `query {
    viewer {
      isSponsoring(account: "${account}")
    }
  }`;

  try {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query }),
    });

    if (res.status === 401) {
      clearGitHubSession();
      return false;
    }

    if (!res.ok) {
      return null;
    }

    const data = await res.json();
    return Boolean(data?.data?.viewer?.isSponsoring);
  } catch {
    return null;
  }
}
