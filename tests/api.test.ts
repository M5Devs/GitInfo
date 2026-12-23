import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  fetchRepoDetails,
  fetchGitHubIssueMetrics,
  fetchGitHubTree,
  checkUserStarredRepo,
  checkUserSponsoringAccount,
  detectPrivateRepoScope,
  parseGitHubLastPage,
  GitHubApiError,
  setStoredPat,
  getStoredPat,
  PAT_STORAGE_KEY,
} from '../src/api/github';
import { setStoredOAuthToken, getStoredOAuthToken, getUserSession } from '../src/utils/auth';
import { GitLabDriver } from '../src/api/gitlab';
import { formatRepoSize } from '../src/utils/formatters';
import {
  getRepoVisibilityBadge,
  applyRepoVisibilityBadge,
  getErrorPresentation,
  PRIVATE_REPO_MESSAGE,
  PRIVATE_REPO_ACTION_LABEL,
  GITHUB_PAT_PREFILL_URL,
  SAML_SSO_NOTE,
} from '../src/utils/repoVisibility';

describe('GitHub API Module', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    localStorage.clear();
  });

  it('parses the last page from a GitHub Link header', () => {
    expect(
      parseGitHubLastPage(
        '<https://api.github.com/repos/acme/demo/commits?per_page=1&page=2>; rel="next", <https://api.github.com/repos/acme/demo/commits?per_page=1&page=1250300>; rel="last"'
      )
    ).toBe(1250300);
    expect(parseGitHubLastPage('<https://api.github.com/commits?page=2>; rel="next"')).toBeNull();
    expect(parseGitHubLastPage(null)).toBeNull();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stores PAT in the unified user session vault', () => {
    setStoredPat('ghp_test123');
    expect(getStoredPat()).toBe('ghp_test123');
    expect(getUserSession()?.vault.githubPat).toBe('ghp_test123');
    expect(localStorage.getItem(PAT_STORAGE_KEY)).toBeNull();

    setStoredPat('');
    expect(getStoredPat()).toBeNull();
  });

  it('fetches repo and languages successfully', async () => {
    const mockRepoData = {
      id: 1,
      name: 'react',
      full_name: 'facebook/react',
      owner: { login: 'facebook', avatar_url: '', html_url: '' },
      html_url: 'https://github.com/facebook/react',
      description: 'The library for web and native user interfaces.',
      homepage: 'https://react.dev',
      private: false,
      size: 180000,
      stargazers_count: 220000,
      watchers_count: 220000,
      forks_count: 45000,
      open_issues_count: 1200,
      language: 'JavaScript',
      license: { key: 'mit', name: 'MIT License', spdx_id: 'MIT' },
      default_branch: 'main',
      pushed_at: '2025-02-15T10:00:00Z',
      created_at: '2013-05-24T16:15:54Z',
      updated_at: '2025-02-15T10:00:00Z',
    };

    const mockLanguages = { JavaScript: 800000, HTML: 20000 };

    (fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => mockRepoData,
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => mockLanguages,
      });

    const result = await fetchRepoDetails('facebook', 'react');

    expect(result.name).toBe('react');
    expect(result.sizeRawKb).toBe(180000);
    expect(result.languages).toEqual(mockLanguages);
  });

  it('separates open/closed issues and pull request outcomes', async () => {
    const counts = [120, 880, 40, 300, 350];
    counts.forEach((total) => {
      (fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ total_count: total }),
      });
    });

    const metrics = await fetchGitHubIssueMetrics('facebook', 'react');

    expect(metrics).toEqual({
      issuesOpen: 120,
      issuesClosed: 880,
      prsOpen: 40,
      prsMerged: 300,
      prsClosed: 50,
      issueClosureRate: 88,
      prMergeRate: 85.7,
    });
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining(
        encodeURIComponent('repo:facebook/react is:issue state:open'),
      ),
      expect.any(Object),
    );
  });

  it('fetches a recursive git tree and preserves truncation state', async () => {
    const tree = {
      sha: 'abc123',
      url: 'https://api.github.com/repos/facebook/react/git/trees/main',
      truncated: true,
      tree: [
        { path: 'src/index.js', mode: '100644', type: 'blob', sha: 'a', size: 12, url: '' },
        { path: 'src', mode: '040000', type: 'tree', sha: 'b', url: '' },
      ],
    };
    (fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => tree,
    });

    const result = await fetchGitHubTree('facebook', 'react', 'main');

    expect(result).toEqual(tree);
    expect(fetch).toHaveBeenCalledWith(
      'https://api.github.com/repos/facebook/react/git/trees/main?recursive=1',
      expect.any(Object),
    );
  });

  it('uses an explicit PAT override instead of the stored OAuth token', async () => {
    setStoredOAuthToken('gho_stored_oauth_token');
    (fetch as any).mockResolvedValue({
      ok: true,
      json: async () => ({ id: 1, full_name: 'EpicGames/UnrealEngine' }),
    });

    await fetchRepoDetails('EpicGames', 'UnrealEngine', 'ghp_override_token');

    expect(fetch).toHaveBeenCalledWith(
      'https://api.github.com/repos/EpicGames/UnrealEngine',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer ghp_override_token',
        }),
      })
    );
  });

  it('throws a not-found GitHubApiError when repo is missing or private', async () => {
    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      headers: new Headers(),
    });

    await expect(fetchRepoDetails('nonexistent', 'repo')).rejects.toMatchObject({
      status: 404,
      isNotFound: true,
      isRateLimit: false,
    });

    const presentation = getErrorPresentation('notFound', 'guest');
    expect(presentation.title).toBe('Private Repository or Not Found');
    expect(presentation.message).toBe(PRIVATE_REPO_MESSAGE);
    expect(presentation.message).toBe(
      'Repository not found or private. If this is a restricted repo like EpicGames/UnrealEngine, use the options below.'
    );
    expect(presentation.actionLabel).toBe(PRIVATE_REPO_ACTION_LABEL);
    expect(presentation.actionLabel).toBe('Sign In with Private Access (1-Click)');
    expect(presentation.showAction).toBe(true);
    expect(presentation.showSamlNote).toBe(true);
    expect(SAML_SSO_NOTE).toContain("'Grant'");
  });

  it('exposes the pre-filled GitHub token setup URL', () => {
    expect(GITHUB_PAT_PREFILL_URL).toBe(
      'https://github.com/settings/tokens/new?description=GitInfo+Token&scopes=repo'
    );
    expect(GITHUB_PAT_PREFILL_URL).toContain('description=GitInfo+Token');
    expect(GITHUB_PAT_PREFILL_URL).toContain('scopes=repo');
  });

  it('classifies 403 access forbidden as private, not rate limit', async () => {
    const headers = new Headers();
    headers.set('x-ratelimit-remaining', '42');

    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      headers,
      json: async () => ({ message: 'Must have admin rights to Repository.' }),
    });

    await expect(fetchRepoDetails('EpicGames', 'UnrealEngine')).rejects.toMatchObject({
      status: 403,
      isForbidden: true,
      isRateLimit: false,
    });
  });

  it('classifies 403 as rate limit only when the API message says rate limit', async () => {
    const headers = new Headers();
    headers.set('x-ratelimit-remaining', '42');

    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      headers,
      json: async () => ({ message: 'API rate limit exceeded for 203.0.113.1.' }),
    });

    await expect(fetchRepoDetails('facebook', 'react')).rejects.toMatchObject({
      status: 403,
      isRateLimit: true,
    });
  });

  it('does not classify 429 without rate-limit evidence as rate limit', async () => {
    const headers = new Headers();
    headers.set('x-ratelimit-remaining', '42');

    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 429,
      statusText: 'Too Many Requests',
      headers,
      json: async () => ({ message: 'Something else went wrong.' }),
    });

    await expect(fetchRepoDetails('facebook', 'react')).rejects.toMatchObject({
      status: 429,
      isRateLimit: false,
    });
  });

  it('returns private: true and the private badge for authorized private repos', async () => {
    const privateRepo = {
      id: 2,
      name: 'UnrealEngine',
      full_name: 'EpicGames/UnrealEngine',
      owner: { login: 'EpicGames', avatar_url: '', html_url: '' },
      html_url: 'https://github.com/EpicGames/UnrealEngine',
      description: 'Game engine',
      homepage: null,
      private: true,
      size: 100,
      stargazers_count: 1,
      watchers_count: 1,
      forks_count: 1,
      open_issues_count: 0,
      language: 'C++',
      license: null,
      default_branch: 'main',
      pushed_at: '2025-01-01T00:00:00Z',
      created_at: '2014-01-01T00:00:00Z',
      updated_at: '2025-01-01T00:00:00Z',
    };

    (fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => privateRepo,
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ 'C++': 1000 }),
      });

    const result = await fetchRepoDetails('EpicGames', 'UnrealEngine');

    expect(result.isPrivate).toBe(true);

    const badge = getRepoVisibilityBadge(result.isPrivate);
    expect(badge.label).toBe('🔒 Private Repository (Authorized Access)');
    expect(badge.className).toContain('amber');
    expect(badge.className).toContain('shadow-');
  });

  it('returns the public badge for public repositories', () => {
    const badge = getRepoVisibilityBadge(false);
    expect(badge.label).toBe('Public Repository');
    expect(badge.className).toContain('indigo');
  });

  it('applies the glowing private badge to the visibility element', () => {
    const element = document.createElement('span');

    applyRepoVisibilityBadge(element, true);

    expect(element.textContent).toBe('🔒 Private Repository (Authorized Access)');
    expect(element.className).toContain('amber');
    expect(element.className).toContain('shadow-');
  });

  it('offers the same 1-click OAuth action for 404 and 403 errors', () => {
    for (const kind of ['notFound', 'forbidden'] as const) {
      const presentation = getErrorPresentation(kind, 'pat');
      expect(presentation.title).toBe('Private Repository or Not Found');
      expect(presentation.actionLabel).toBe('Sign In with Private Access (1-Click)');
      expect(presentation.actionTone).toBe('amber');
      expect(presentation.showAction).toBe(true);
      expect(presentation.showSamlNote).toBe(true);
    }
  });

  it('offers OAuth sign-in for rate limit errors instead of a PAT prompt', () => {
    const presentation = getErrorPresentation('rateLimit', 'guest', 'Rate limit reached.');
    expect(presentation.actionLabel).toBe('Sign In with GitHub (5,000 req/hr)');
    expect(presentation.actionTone).toBe('indigo');
    expect(presentation.showAction).toBe(true);
    expect(presentation.showSamlNote).toBe(false);
  });

  describe('detectPrivateRepoScope', () => {
    it('detects the classic repo scope', async () => {
      const headers = new Headers();
      headers.set('x-oauth-scopes', 'repo, read:user');

      (fetch as any).mockResolvedValueOnce({ ok: true, headers });

      await expect(detectPrivateRepoScope('ghp_private')).resolves.toBe(true);
    });

    it('returns false without the repo scope', async () => {
      const headers = new Headers();
      headers.set('x-oauth-scopes', 'read:user');

      (fetch as any).mockResolvedValueOnce({ ok: true, headers });

      await expect(detectPrivateRepoScope('ghp_public')).resolves.toBe(false);
    });

    it('detects fine-grained contents read permission', async () => {
      const headers = new Headers();
      headers.set('x-accepted-github-permissions', 'contents=read; metadata=read');

      (fetch as any).mockResolvedValueOnce({ ok: true, headers });

      await expect(detectPrivateRepoScope('github_pat_private')).resolves.toBe(true);
    });

    it('returns false on API failure or network error', async () => {
      (fetch as any).mockResolvedValueOnce({ ok: false, headers: new Headers() });
      await expect(detectPrivateRepoScope('bad_token')).resolves.toBe(false);

      (fetch as any).mockRejectedValueOnce(new Error('network'));
      await expect(detectPrivateRepoScope('bad_token')).resolves.toBe(false);
    });
  });

  it('invokes signOut on 401 response in fetchRepoDetails', async () => {
    setStoredOAuthToken('gho_invalid');

    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      headers: new Headers(),
    });

    await expect(fetchRepoDetails('facebook', 'react')).rejects.toThrow(GitHubApiError);
    expect(getStoredOAuthToken()).toBeNull();
  });

  it('throws rate limit error when status is 403 and rate limit is reached', async () => {
    const headers = new Headers();
    headers.set('x-ratelimit-remaining', '0');

    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      headers,
      json: async () => ({ message: 'API rate limit exceeded' }),
    });

    try {
      await fetchRepoDetails('facebook', 'react');
    } catch (err: any) {
      expect(err).toBeInstanceOf(GitHubApiError);
      expect(err.status).toBe(403);
      expect(err.isRateLimit).toBe(true);
    }
  });

  describe('checkUserStarredRepo', () => {
    it('returns true when user has starred repo (HTTP 204)', async () => {
      (fetch as any).mockResolvedValueOnce({
        status: 204,
      });

      const isStarred = await checkUserStarredRepo('M5Devs', 'GitInfo', 'test_token');
      expect(isStarred).toBe(true);
      expect(fetch).toHaveBeenCalledWith(
        'https://api.github.com/user/starred/M5Devs/GitInfo',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer test_token',
          }),
        })
      );
    });

    it('returns false when user has not starred repo (HTTP 404)', async () => {
      (fetch as any).mockResolvedValueOnce({
        status: 404,
      });

      const isStarred = await checkUserStarredRepo('M5Devs', 'GitInfo', 'test_token');
      expect(isStarred).toBe(false);
    });

    it('returns null on network failure so cached verification state is preserved', async () => {
      (fetch as any).mockRejectedValueOnce(new Error('Network error'));

      const isStarred = await checkUserStarredRepo('M5Devs', 'GitInfo', 'test_token');
      expect(isStarred).toBeNull();
    });

    it('invokes signOut on 401 status', async () => {
      setStoredOAuthToken('gho_invalid');

      (fetch as any).mockResolvedValueOnce({
        status: 401,
      });

      const isStarred = await checkUserStarredRepo('M5Devs', 'GitInfo', 'gho_invalid');
      expect(isStarred).toBe(false);
      expect(getStoredOAuthToken()).toBeNull();
    });
  });

  describe('checkUserSponsoringAccount', () => {
    it('returns true when user is sponsoring account via GraphQL', async () => {
      (fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            viewer: {
              isSponsoring: true,
            },
          },
        }),
      });

      const isSponsoring = await checkUserSponsoringAccount('M5Devs', 'test_token');
      expect(isSponsoring).toBe(true);
    });

    it('returns false when user is not sponsoring account via GraphQL', async () => {
      (fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            viewer: {
              isSponsoring: false,
            },
          },
        }),
      });

      const isSponsoring = await checkUserSponsoringAccount('M5Devs', 'test_token');
      expect(isSponsoring).toBe(false);
    });

    it('returns null when network API call fails', async () => {
      (fetch as any).mockRejectedValueOnce(new Error('Network failure'));

      const isSponsoring = await checkUserSponsoringAccount('M5Devs', 'test_token');
      expect(isSponsoring).toBeNull();
    });

    it('invokes signOut on 401 status in GraphQL call', async () => {
      setStoredOAuthToken('gho_invalid');

      (fetch as any).mockResolvedValueOnce({
        ok: false,
        status: 401,
      });

      const isSponsoring = await checkUserSponsoringAccount('M5Devs', 'gho_invalid');
      expect(isSponsoring).toBe(false);
      expect(getStoredOAuthToken()).toBeNull();
    });
  });
});

describe('GitLab size fallback', () => {
  const project = {
    id: 1,
    name: 'demo',
    path: 'demo',
    path_with_namespace: 'group/demo',
    description: 'Demo project',
    visibility: 'public',
    web_url: 'https://gitlab.com/group/demo',
    avatar_url: null,
    default_branch: 'main',
    last_activity_at: '2026-01-01T00:00:00Z',
    star_count: 10,
    forks_count: 2,
    open_issues_count: 3,
    statistics: null,
    namespace: { full_path: 'group' },
    license: null,
  };

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sums language bytes when GitLab statistics are null', async () => {
    const languages = {
      TypeScript: 80 * 1024 * 1024,
      JavaScript: 40 * 1024 * 1024,
    };

    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => project })
      .mockResolvedValueOnce({ ok: true, json: async () => languages })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'X-Total': '3' }),
        json: async () => [],
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'X-Total': '1' }),
        json: async () => [],
      });

    const result = await new GitLabDriver().fetchRepo('group', 'demo');
    const formatted = formatRepoSize(result.sizeRawKb);

    expect(result.sizeRawKb).toBe(122880);
    expect(result.sizeSource).toBe('languages');
    expect(result.isEstimatedSourceSize).toBe(true);
    expect(formatted.formattedString).toBe('120.00 MB');
    expect(formatted.weightCategory).toBe('heavy');
  });

  it('falls back to the archive content length when languages are unavailable', async () => {
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => project })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'X-Total': '3' }),
        json: async () => [],
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'X-Total': '1' }),
        json: async () => [],
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'content-length': String(5 * 1024 * 1024) }),
      });

    const result = await new GitLabDriver().fetchRepo('group', 'demo');

    expect(result.sizeRawKb).toBe(5120);
    expect(result.zipSnapshotSizeKb).toBe(5120);
    expect(result.sizeSource).toBe('archive');
    expect(result.isEstimatedSourceSize).toBe(true);
  });
});
