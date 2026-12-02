import { setStoredCodebergToken } from '../utils/auth';
import { CORS_PROXY_FALLBACK_MESSAGE, CorsProxyError, fetchWithCorsFallback } from './corsProxy';
import { getEffectiveCodebergToken } from './tokens';
import { PlatformApiError, type PlatformDriver, type RepoData } from './types';

interface CodebergRepo {
  name: string;
  full_name?: string;
  description: string | null;
  private: boolean;
  size: number;
  stars_count: number;
  forks_count: number;
  open_issues_count: number;
  watchers_count?: number;
  default_branch: string;
  updated_at: string;
  html_url: string;
  website?: string;
  license?: string | { name?: string; spdx_id?: string; spdx?: string } | null;
  owner?: {
    login?: string;
    username?: string;
    avatar_url?: string;
  };
}

function normalizeHost(customHost?: string, fallback = 'codeberg.org'): string {
  const value = customHost?.trim().replace(/^https?:\/\//i, '').replace(/\/+$/g, '');
  return value || fallback;
}

export class CodebergDriver implements PlatformDriver {
  readonly platform = 'codeberg' as const;

  async fetchRepo(
    owner: string,
    repo: string,
    tokenOverride?: string,
    customHost?: string
  ): Promise<RepoData> {
    const token = tokenOverride !== undefined ? tokenOverride : getEffectiveCodebergToken();
    const host = normalizeHost(customHost);
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    if (token) {
      headers.Authorization = `token ${token.trim()}`;
    }

    const baseUrl = `https://${host}/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

    try {
      const repoRes = await fetchWithCorsFallback(baseUrl, { headers });

      if (!repoRes.ok) {
        if (repoRes.status === 401) {
          setStoredCodebergToken(null);
          throw new PlatformApiError(
            'codeberg',
            'Codeberg token invalid or expired. It was removed from the Vault.',
            401
          );
        }
        if (repoRes.status === 404) {
          throw new PlatformApiError(
            'codeberg',
            `Repository "${owner}/${repo}" was not found or is private.`,
            404
          );
        }
        if (repoRes.status === 403) {
          throw new PlatformApiError(
            'codeberg',
            'This Codeberg repository is private or requires explicit access.',
            403
          );
        }
        if (repoRes.status === 429) {
          throw new PlatformApiError(
            'codeberg',
            'Codeberg API rate limit exceeded. Add a Codeberg token in the Vault to continue.',
            429,
            { isRateLimit: true }
          );
        }

        throw new PlatformApiError(
          'codeberg',
          `Codeberg API error (${repoRes.status}): ${repoRes.statusText}`,
          repoRes.status
        );
      }

      const repoData: CodebergRepo = await repoRes.json();
      let languages: Record<string, number> = {};

      try {
        const languagesRes = await fetchWithCorsFallback(`${baseUrl}/languages`, { headers });
        if (languagesRes.ok) {
          languages = await languagesRes.json();
        }
      } catch {
        languages = {};
      }

      return normalizeCodebergRepo(repoData, languages, owner, repo, host);
    } catch (error) {
      if (error instanceof PlatformApiError) {
        throw error;
      }

      if (error instanceof CorsProxyError) {
        throw new PlatformApiError('codeberg', CORS_PROXY_FALLBACK_MESSAGE, 0, {
          isCorsBlocked: true,
        });
      }

      throw new PlatformApiError(
        'codeberg',
        'Network error. Please check your internet connection and try again.',
        0
      );
    }
  }
}

function normalizeLicense(license: CodebergRepo['license']): string {
  if (!license) return 'No License';
  if (typeof license === 'string') return license || 'No License';
  return license.spdx_id || license.spdx || license.name || 'No License';
}

function normalizeCodebergRepo(
  repoData: CodebergRepo,
  languages: Record<string, number>,
  fallbackOwner: string,
  fallbackRepo: string,
  host: string
): RepoData {
  const owner = repoData.owner?.login || repoData.owner?.username || fallbackOwner;
  const repo = repoData.name || fallbackRepo;
  const branch = repoData.default_branch || 'main';

  return {
    platform: 'codeberg',
    host,
    owner,
    repo,
    name: repoData.name || repo,
    description: repoData.description || '',
    isPrivate: repoData.private === true,
    sizeRawKb: repoData.size || 0,
    stars: repoData.stars_count || 0,
    forks: repoData.forks_count || 0,
    openIssues: repoData.open_issues_count || 0,
    watchers: repoData.watchers_count,
    license: normalizeLicense(repoData.license),
    defaultBranch: branch,
    lastPushed: repoData.updated_at || '',
    languages,
    zipDownloadUrl: `https://${host}/${owner}/${repo}/archive/${branch}.zip`,
    shallowCloneUrl: `https://${host}/${owner}/${repo}.git`,
    htmlUrl: repoData.html_url || `https://${host}/${owner}/${repo}`,
    avatarUrl: repoData.owner?.avatar_url || '',
    homepage: repoData.website || null,
  };
}
