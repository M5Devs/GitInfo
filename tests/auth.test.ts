import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  setStoredOAuthToken,
  getStoredOAuthToken,
  setStoredPat,
  getStoredPat,
  activatePat,
  getActiveToken,
  getAuthType,
  setStoredUserProfile,
  getStoredUserProfile,
  setStoredPlan,
  getStoredPlan,
  getStoredGigachadVerified,
  setStoredGigachadVerified,
  getStoredPatronVerified,
  setStoredPatronVerified,
  getPrivateRepoAccessEnabled,
  setPrivateRepoAccessEnabled,
  buildGitHubOAuthUrl,
  initiatePrivateOAuth,
  initiateGitLabOAuth,
  initiateCodebergOAuth,
  OAUTH_SCOPE_STANDARD,
  OAUTH_SCOPE_PRIVATE,
  OAUTH_RETURN_URL_KEY,
  PENDING_OAUTH_PROVIDER_KEY,
  USER_SESSION_KEY,
  OAUTH_TOKEN_KEY,
  PAT_STORAGE_KEY,
  USER_PROFILE_KEY,
  USER_PLAN_KEY,
  getUserSession,
  setUserSession,
  signOut,
  handleOAuthCallback,
  getOAuthCallbackProvider,
  fetchGitHubUserProfile,
} from '../src/utils/auth';
import {
  getEffectiveGitHubToken,
  getEffectiveGitLabToken,
  getEffectiveCodebergToken,
  getEffectiveGiteaToken,
} from '../src/api/github';

describe('Auth Utility Module', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('handles OAuth token storage correctly', () => {
    expect(getStoredOAuthToken()).toBeNull();
    setStoredOAuthToken('gho_testoauth123');
    expect(getStoredOAuthToken()).toBe('gho_testoauth123');

    setStoredOAuthToken('');
    expect(getStoredOAuthToken()).toBeNull();
  });

  it('determines active token and auth type with PAT priority', () => {
    expect(getAuthType()).toBe('guest');
    expect(getActiveToken()).toBeNull();

    setStoredPat('ghp_testpat');
    expect(getAuthType()).toBe('pat');
    expect(getActiveToken()).toBe('ghp_testpat');

    // PAT wins over OAuth for private-org access, but the OAuth session remains intact
    setStoredOAuthToken('gho_testoauth');
    expect(getAuthType()).toBe('pat');
    expect(getActiveToken()).toBe('ghp_testpat');
    expect(getStoredOAuthToken()).toBe('gho_testoauth');
    expect(getStoredPat()).toBe('ghp_testpat');
  });

  it('attaches a PAT to the session vault without wiping OAuth', () => {
    setStoredOAuthToken('gho_testoauth');
    setStoredPat('ghp_old');

    activatePat('ghp_new', true);

    expect(getStoredOAuthToken()).toBe('gho_testoauth');
    expect(getStoredPat()).toBe('ghp_new');
    expect(getActiveToken()).toBe('ghp_new');
    expect(getAuthType()).toBe('pat');
    expect(getPrivateRepoAccessEnabled()).toBe(true);

    const session = getUserSession();
    expect(session?.oauthToken).toBe('gho_testoauth');
    expect(session?.vault.githubPat).toBe('ghp_new');
  });

  it('getEffectiveGitHubToken prioritizes the vault PAT, then OAuth, then guest', () => {
    expect(getEffectiveGitHubToken()).toBeNull();

    setStoredOAuthToken('gho_effective');
    expect(getEffectiveGitHubToken()).toBe('gho_effective');

    setStoredPat('ghp_effective');
    expect(getEffectiveGitHubToken()).toBe('ghp_effective');
    expect(getStoredOAuthToken()).toBe('gho_effective');

    setStoredPat('');
    expect(getEffectiveGitHubToken()).toBe('gho_effective');

    setStoredOAuthToken('');
    expect(getEffectiveGitHubToken()).toBeNull();
  });

  it('resolves future platform tokens from the session vault', () => {
    setUserSession({
      username: 'vault-user',
      avatarUrl: '',
      plan: 'pro',
      vault: {
        gitlabToken: 'glpat_test',
        codebergToken: 'codeberg_test',
        giteaToken: 'gitea_test',
      },
    });

    expect(getEffectiveGitLabToken()).toBe('glpat_test');
    expect(getEffectiveCodebergToken()).toBe('codeberg_test');
    expect(getEffectiveGiteaToken()).toBe('gitea_test');
  });

  it('migrates legacy per-key credentials into a single session vault', () => {
    const profile = {
      login: 'legacyuser',
      avatar_url: 'https://example.com/avatar.png',
      html_url: 'https://github.com/legacyuser',
      name: 'Legacy User',
      bio: null,
      public_repos: 3,
    };
    localStorage.setItem(OAUTH_TOKEN_KEY, 'gho_legacy');
    localStorage.setItem(PAT_STORAGE_KEY, 'ghp_legacy');
    localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(profile));
    localStorage.setItem(USER_PLAN_KEY, 'gigachad');

    const session = getUserSession();

    expect(session).toMatchObject({
      username: 'legacyuser',
      avatarUrl: 'https://example.com/avatar.png',
      plan: 'gigachad',
      oauthToken: 'gho_legacy',
      vault: { githubPat: 'ghp_legacy' },
    });
    expect(localStorage.getItem(USER_SESSION_KEY)).toBeTruthy();
    expect(localStorage.getItem(OAUTH_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(PAT_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(USER_PROFILE_KEY)).toBeNull();
    expect(localStorage.getItem(USER_PLAN_KEY)).toBeNull();
  });

  it('manages user profile JSON in localStorage', () => {
    const profile = {
      login: 'octocat',
      avatar_url: 'https://github.com/images/error/octocat_happy.gif',
      html_url: 'https://github.com/octocat',
      name: 'monalisa octocat',
      bio: 'There once was a github octocat...',
      public_repos: 8,
    };

    setStoredUserProfile(profile);
    expect(getStoredUserProfile()).toEqual(profile);

    setStoredUserProfile(null);
    expect(getStoredUserProfile()).toBeNull();
  });

  it('handles user plan tier setting and fallbacks', () => {
    expect(getStoredPlan()).toBe('guest');

    setStoredPlan('pro');
    expect(getStoredPlan()).toBe('pro');

    setStoredPlan('gigachad');
    expect(getStoredPlan()).toBe('gigachad');

    setStoredPlan('patron');
    expect(getStoredPlan()).toBe('patron');
  });

  it('manages gigachad and patron verification storage', () => {
    expect(getStoredGigachadVerified()).toBe(false);
    expect(getStoredPatronVerified()).toBe(false);

    setStoredGigachadVerified(true);
    expect(getStoredGigachadVerified()).toBe(true);

    setStoredPatronVerified(true);
    expect(getStoredPatronVerified()).toBe(true);
  });

  it('manages private repository access preference', () => {
    expect(getPrivateRepoAccessEnabled()).toBe(false);

    setPrivateRepoAccessEnabled(true);
    expect(getPrivateRepoAccessEnabled()).toBe(true);

    setPrivateRepoAccessEnabled(false);
    expect(getPrivateRepoAccessEnabled()).toBe(false);
  });

  it('builds OAuth authorize URLs with the requested scope', () => {
    const standard = new URL(buildGitHubOAuthUrl('client123', 'https://example.com/', false));
    expect(standard.searchParams.get('scope')).toBe(OAUTH_SCOPE_STANDARD);
    expect(standard.searchParams.get('scope')).toBe('read:user');
    expect(standard.searchParams.get('state')).toBe('github');

    const withPrivate = new URL(buildGitHubOAuthUrl('client123', 'https://example.com/', true));
    expect(withPrivate.searchParams.get('scope')).toBe(OAUTH_SCOPE_PRIVATE);
    expect(withPrivate.searchParams.get('scope')).toBe('read:user,repo');
  });

  it('initiatePrivateOAuth requests repo scope and preserves the return URL', () => {
    const originalLocation = window.location;
    delete (window as any).location;
    (window as any).location = {
      origin: 'http://localhost',
      pathname: '/',
      search: '?repo=EpicGames/UnrealEngine',
      href: '',
    };

    initiatePrivateOAuth('client123');

    expect((window as any).location.href).toContain('scope=read%3Auser%2Crepo');
    expect(getPrivateRepoAccessEnabled()).toBe(true);
    expect(sessionStorage.getItem(PENDING_OAUTH_PROVIDER_KEY)).toBe('github');
    expect(sessionStorage.getItem(OAUTH_RETURN_URL_KEY)).toBe('/?repo=EpicGames/UnrealEngine');

    (window as any).location = originalLocation;
  });

  it('stores pending provider and state for GitLab and Codeberg OAuth', () => {
    const originalLocation = window.location;
    delete (window as any).location;
    (window as any).location = {
      origin: 'http://localhost',
      pathname: '/',
      search: '',
      href: '',
    };

    expect(initiateGitLabOAuth('gitlab-client')).toBe(true);
    expect(sessionStorage.getItem(PENDING_OAUTH_PROVIDER_KEY)).toBe('gitlab');
    expect((window as any).location.href).toContain('state=gitlab');

    expect(initiateCodebergOAuth('codeberg-client')).toBe(true);
    expect(sessionStorage.getItem(PENDING_OAUTH_PROVIDER_KEY)).toBe('codeberg');
    expect((window as any).location.href).toContain('state=codeberg');

    (window as any).location = originalLocation;
  });

  it('clears all credentials and verifications on signOut', () => {
    setStoredOAuthToken('gho_test');
    setStoredPat('ghp_test');
    setStoredUserProfile({
      login: 'user',
      avatar_url: '',
      html_url: '',
      name: null,
      bio: null,
      public_repos: 0,
    });
    setStoredPlan('patron');
    setStoredGigachadVerified(true);
    setStoredPatronVerified(true);
    setPrivateRepoAccessEnabled(true);

    signOut();

    expect(getStoredOAuthToken()).toBeNull();
    expect(getStoredPat()).toBeNull();
    expect(getStoredUserProfile()).toBeNull();
    expect(getUserSession()).toBeNull();
    expect(localStorage.getItem(USER_SESSION_KEY)).toBeNull();
    expect(getStoredPlan()).toBe('guest');
    expect(getStoredGigachadVerified()).toBe(false);
    expect(getStoredPatronVerified()).toBe(false);
    expect(getPrivateRepoAccessEnabled()).toBe(false);
  });

  it('cleans OAuth code parameter from URL using replaceState', async () => {
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    // Simulate returning with ?code=12345
    delete (window as any).location;
    (window as any).location = new URL('http://localhost/?code=12345&state=test');

    (fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'gho_newtoken' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          login: 'testuser',
          avatar_url: '',
          html_url: '',
          name: 'Test',
          bio: '',
          public_repos: 5,
        }),
      });

    const result = await handleOAuthCallback();

    expect(replaceStateSpy).toHaveBeenCalledWith({}, expect.any(String), '/');
    expect(result?.token).toBe('gho_newtoken');
    expect(getStoredOAuthToken()).toBe('gho_newtoken');
  });

  it('enables private access when OAuth returns repo scope', async () => {
    delete (window as any).location;
    (window as any).location = new URL('http://localhost/?code=abc');

    (fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'gho_private', scope: 'read:user,repo' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          login: 'user',
          avatar_url: '',
          html_url: '',
          name: null,
          bio: null,
          public_repos: 1,
        }),
      });

    await handleOAuthCallback();

    expect(getPrivateRepoAccessEnabled()).toBe(true);
  });

  it('keeps private access disabled when OAuth returns only read:user scope', async () => {
    setPrivateRepoAccessEnabled(true);

    delete (window as any).location;
    (window as any).location = new URL('http://localhost/?code=abc');

    (fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'gho_standard', scope: 'read:user' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          login: 'user',
          avatar_url: '',
          html_url: '',
          name: null,
          bio: null,
          public_repos: 1,
        }),
      });

    await handleOAuthCallback();

    expect(getPrivateRepoAccessEnabled()).toBe(false);
  });

  it('restores the pre-OAuth URL after a successful callback', async () => {
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');
    sessionStorage.setItem(OAUTH_RETURN_URL_KEY, '/?repo=EpicGames/UnrealEngine');

    delete (window as any).location;
    (window as any).location = new URL('http://localhost/?code=abc');

    (fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'gho_return', scope: 'read:user,repo' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          login: 'user',
          avatar_url: '',
          html_url: '',
          name: null,
          bio: null,
          public_repos: 1,
        }),
      });

    await handleOAuthCallback();

    expect(replaceStateSpy).toHaveBeenCalledWith(
      {},
      expect.any(String),
      '/?repo=EpicGames/UnrealEngine'
    );
    expect(sessionStorage.getItem(OAUTH_RETURN_URL_KEY)).toBeNull();
  });

  it('routes a GitLab OAuth callback to /api/auth/gitlab and stores the vault token', async () => {
    sessionStorage.setItem(PENDING_OAUTH_PROVIDER_KEY, 'gitlab');

    delete (window as any).location;
    (window as any).location = new URL('http://localhost/?code=gl_code&state=gitlab');

    (fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'glpat_oauth_token' }),
    });

    const result = await handleOAuthCallback();

    expect(fetch).toHaveBeenCalledWith(
      '/api/auth/gitlab',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ code: 'gl_code', redirect_uri: 'http://localhost/' }),
      })
    );
    expect(result).toMatchObject({ provider: 'gitlab', token: 'glpat_oauth_token' });
    expect(getEffectiveGitLabToken()).toBe('glpat_oauth_token');
    expect(getUserSession()?.vault.gitlabToken).toBe('glpat_oauth_token');
    expect(sessionStorage.getItem(PENDING_OAUTH_PROVIDER_KEY)).toBeNull();
  });

  it('uses pending_oauth_provider when the callback has no state parameter', async () => {
    sessionStorage.setItem(PENDING_OAUTH_PROVIDER_KEY, 'codeberg');

    delete (window as any).location;
    (window as any).location = new URL('http://localhost/?code=cb_code');

    (fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'codeberg_oauth_token' }),
    });

    const result = await handleOAuthCallback();

    expect(fetch).toHaveBeenCalledWith(
      '/api/auth/codeberg',
      expect.objectContaining({ method: 'POST' })
    );
    expect(result).toMatchObject({ provider: 'codeberg', token: 'codeberg_oauth_token' });
    expect(getUserSession()?.vault.codebergToken).toBe('codeberg_oauth_token');
    expect(getEffectiveCodebergToken()).toBe('codeberg_oauth_token');
    expect(sessionStorage.getItem(PENDING_OAUTH_PROVIDER_KEY)).toBeNull();
  });

  it('detects the OAuth callback provider from state or pending storage', () => {
    delete (window as any).location;
    (window as any).location = new URL('http://localhost/?code=abc&state=gitlab');
    expect(getOAuthCallbackProvider()).toBe('gitlab');

    (window as any).location = new URL('http://localhost/?code=abc');
    expect(getOAuthCallbackProvider()).toBe('github');

    sessionStorage.setItem(PENDING_OAUTH_PROVIDER_KEY, 'codeberg');
    expect(getOAuthCallbackProvider()).toBe('codeberg');

    (window as any).location = new URL('http://localhost/');
    expect(getOAuthCallbackProvider()).toBeNull();
  });

  it('surfaces backend OAuth errors without wiping the existing session', async () => {
    setStoredOAuthToken('gho_existing');
    sessionStorage.setItem(PENDING_OAUTH_PROVIDER_KEY, 'gitlab');

    delete (window as any).location;
    (window as any).location = new URL('http://localhost/?code=bad_code&state=gitlab');

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({
        error: 'invalid_grant',
        error_description: 'The provided authorization grant is invalid',
      }),
    });

    await expect(handleOAuthCallback()).rejects.toThrow(
      'The provided authorization grant is invalid'
    );
    expect(consoleSpy).toHaveBeenCalled();
    expect(getStoredOAuthToken()).toBe('gho_existing');
    expect(sessionStorage.getItem(PENDING_OAUTH_PROVIDER_KEY)).toBeNull();
  });

  it('invokes signOut on 401 response in fetchGitHubUserProfile', async () => {
    setStoredOAuthToken('gho_invalid');

    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 401,
    });

    await expect(fetchGitHubUserProfile('gho_invalid')).rejects.toThrow();
    expect(getStoredOAuthToken()).toBeNull();
  });
});
