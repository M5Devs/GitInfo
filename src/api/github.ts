import { clearGitHubSession } from '../utils/auth';
import { getEffectiveGitHubToken } from './tokens';
import { PlatformApiError, type PlatformDriver, type RepoData } from './types';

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
}

export type GitHubLanguagesData = Record<string, number>;

interface GitHubRepoResponse {
  repo: GitHubRepoData;
  languages: GitHubLanguagesData;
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
    return normalizeGitHubRepo(raw.repo, raw.languages, owner, repo);
  }
}

function normalizeGitHubRepo(
  repoData: GitHubRepoData,
  languages: GitHubLanguagesData,
  fallbackOwner: string,
  fallbackRepo: string
): RepoData {
  const owner = repoData.owner?.login || fallbackOwner;
  const repo = repoData.name || fallbackRepo;
  const branch = repoData.default_branch || 'main';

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
    openIssues: repoData.open_issues_count || 0,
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

    return {
      repo: repoData,
      languages: languagesData,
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
