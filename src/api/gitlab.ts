import { setStoredGitLabToken } from '../utils/auth';
import { getEffectiveGitLabToken } from './tokens';
import { PlatformApiError, type PlatformDriver, type RepoData } from './types';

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
  };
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

export class GitLabDriver implements PlatformDriver {
  readonly platform = 'gitlab' as const;

  async fetchRepo(owner: string, repo: string, tokenOverride?: string): Promise<RepoData> {
    const token = tokenOverride !== undefined ? tokenOverride : getEffectiveGitLabToken();
    const headers = getGitLabHeaders(token);

    const target = `${owner}/${repo}`;
    const encodedPath = encodeURIComponent(target);
    const baseUrl = `https://gitlab.com/api/v4/projects/${encodedPath}`;

    try {
      const projectRes = await fetch(`${baseUrl}?statistics=true`, { headers });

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
        const languagesRes = await fetch(`${baseUrl}/languages`, { headers });
        if (languagesRes.ok) {
          languages = await languagesRes.json();
        }
      } catch {
        languages = {};
      }

      try {
        const issuesRes = await fetch(`${baseUrl}/issues_statistics?scope=all`, { headers });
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

      return normalizeGitLabProject(project, languages, openIssues, owner, repo);
    } catch (error) {
      if (error instanceof PlatformApiError) {
        throw error;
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
  fallbackRepo: string
): RepoData {
  const pathWithNamespace = project.path_with_namespace || `${fallbackOwner}/${fallbackRepo}`;
  const owner = project.namespace?.full_path || fallbackOwner;
  const repo = project.path || fallbackRepo;
  const branch = project.default_branch || 'main';
  const repositorySizeBytes = project.statistics?.repository_size || 0;

  return {
    platform: 'gitlab',
    owner,
    repo,
    name: project.name || repo,
    description: project.description || '',
    isPrivate: project.visibility !== 'public',
    sizeRawKb: Math.round(repositorySizeBytes / 1024),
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
    zipDownloadUrl: `https://gitlab.com/${pathWithNamespace}/-/archive/${branch}/${repo}-${branch}.zip`,
    shallowCloneUrl: `https://gitlab.com/${pathWithNamespace}.git`,
    htmlUrl: project.web_url || `https://gitlab.com/${pathWithNamespace}`,
    avatarUrl: project.avatar_url || project.namespace?.avatar_url || '',
    homepage: null,
  };
}
