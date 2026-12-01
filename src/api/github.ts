import {
  getUserSession,
  getStoredPat,
  getStoredOAuthToken,
  setStoredPat,
  PAT_STORAGE_KEY,
  signOut,
} from '../utils/auth';

export { getStoredPat, setStoredPat, PAT_STORAGE_KEY };

/**
 * Central token resolver for GitHub requests.
 * A user-supplied PAT wins over OAuth because orgs like UnrealEngine often
 * require a personal token even when an OAuth session exists.
 */
export function getEffectiveGitHubToken(): string | null {
  const session = getUserSession();
  const pat = session?.vault.githubPat || getStoredPat();
  if (pat) return pat;
  return session?.oauthToken || getStoredOAuthToken();
}

/** Vault-backed resolvers for the upcoming multi-platform integrations. */
export function getEffectiveGitLabToken(): string | null {
  return getUserSession()?.vault.gitlabToken || null;
}

export function getEffectiveCodebergToken(): string | null {
  return getUserSession()?.vault.codebergToken || null;
}

export function getEffectiveGiteaToken(): string | null {
  return getUserSession()?.vault.giteaToken || null;
}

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

export interface RepoDetails {
  repo: GitHubRepoData;
  languages: GitHubLanguagesData;
}

export interface RateLimitStatus {
  limit: number;
  remaining: number;
  resetUnix: number;
  used: number;
}

export class GitHubApiError extends Error {
  status: number;
  isRateLimit: boolean;
  isNotFound: boolean;
  isForbidden: boolean;

  constructor(message: string, status: number, options: { isRateLimit?: boolean } = {}) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
    this.isRateLimit = options.isRateLimit === true;
    this.isNotFound = status === 404;
    this.isForbidden = status === 403;
  }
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
      signOut();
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

export async function fetchRepoDetails(owner: string, repo: string, customPat?: string): Promise<RepoDetails> {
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
        signOut();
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
      signOut();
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
      signOut();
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
