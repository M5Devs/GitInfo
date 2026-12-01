import { setStoredGiteaToken } from '../utils/auth';
import { getEffectiveGiteaToken } from './tokens';
import { PlatformApiError, type PlatformDriver, type RepoData } from './types';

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
  default_branch: string;
  updated_at: string;
  html_url: string;
  website?: string;
  avatar_url?: string;
  licenses?: string[] | null;
  license?: string | GiteaLicense | null;
  owner?: {
    login?: string;
    username?: string;
    avatar_url?: string;
  };
}

function normalizeHost(customHost?: string, fallback = 'gitea.com'): string {
  const value = customHost?.trim().replace(/^https?:\/\//i, '').replace(/\/+$/g, '');
  return value || fallback;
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

      return normalizeGiteaRepository(repository, languages, owner, repo, host);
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
  fallbackOwner: string,
  fallbackRepo: string,
  host: string
): RepoData {
  const owner = repository.owner?.login || repository.owner?.username || fallbackOwner;
  const repo = repository.name || fallbackRepo;
  const branch = repository.default_branch || 'main';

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
    openIssues: repository.open_issues_count || 0,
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
  };
}
