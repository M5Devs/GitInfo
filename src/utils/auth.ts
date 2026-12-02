export interface UserProfile {
  login: string;
  avatar_url: string;
  html_url: string;
  name: string | null;
  bio: string | null;
  public_repos: number;
}

export type PlanTier = 'guest' | 'pro' | 'gigachad' | 'patron';

export interface UserSession {
  username: string;
  avatarUrl: string;
  plan: PlanTier;
  oauthToken?: string;
  vault: {
    githubPat?: string;
    gitlabToken?: string;
    codebergToken?: string;
    giteaToken?: string;
  };
  /** Full GitHub profile snapshot for the existing header and dashboard UI. */
  profile?: UserProfile;
  gigachadVerified?: boolean;
  patronVerified?: boolean;
}

export const USER_SESSION_KEY = 'gitinfo_user_session';
export const OAUTH_TOKEN_KEY = 'gitinfo_github_oauth_token';
export const PAT_STORAGE_KEY = 'gitinfo_github_pat';
export const USER_PROFILE_KEY = 'gitinfo_user_profile';
export const USER_PLAN_KEY = 'gitinfo_user_plan';
export const GIGACHAD_VERIFIED_KEY = 'gitinfo_gigachad_verified';
export const PATRON_VERIFIED_KEY = 'gitinfo_patron_verified';
export const PRIVATE_REPO_ACCESS_KEY = 'gitinfo_private_repo_access';
export const OAUTH_RETURN_URL_KEY = 'gitinfo_oauth_return_url';
export const PENDING_OAUTH_PROVIDER_KEY = 'pending_oauth_provider';

export const OAUTH_SCOPE_STANDARD = 'read:user';
export const OAUTH_SCOPE_PRIVATE = 'read:user,repo';

const VALID_PLANS: PlanTier[] = ['guest', 'pro', 'gigachad', 'patron'];
const LEGACY_KEYS = [
  OAUTH_TOKEN_KEY,
  PAT_STORAGE_KEY,
  USER_PROFILE_KEY,
  USER_PLAN_KEY,
  GIGACHAD_VERIFIED_KEY,
  PATRON_VERIFIED_KEY,
];

// Default Client ID for GitHub OAuth app if not set in Vite env
export const GITHUB_CLIENT_ID = import.meta.env.VITE_GITHUB_CLIENT_ID || 'Ov23liGitInfoDefault';
export const GITLAB_CLIENT_ID = import.meta.env.VITE_GITLAB_CLIENT_ID || '';
export const CODEBERG_CLIENT_ID = import.meta.env.VITE_CODEBERG_CLIENT_ID || '';
export const GITLAB_OAUTH_SCOPE = 'read_api read_user';
export const CODEBERG_OAUTH_SCOPE = 'read:repository read:user';

export type OAuthProvider = 'github' | 'gitlab' | 'codeberg';

function parseOAuthProvider(value: string | null): OAuthProvider | null {
  return value === 'github' || value === 'gitlab' || value === 'codeberg' ? value : null;
}

export function getPendingOAuthProvider(): OAuthProvider | null {
  try {
    return parseOAuthProvider(sessionStorage.getItem(PENDING_OAUTH_PROVIDER_KEY));
  } catch {
    return null;
  }
}

export function clearPendingOAuthProvider(): void {
  try {
    sessionStorage.removeItem(PENDING_OAUTH_PROVIDER_KEY);
  } catch {
    // Ignore storage errors
  }
}

function storePendingOAuthProvider(provider: OAuthProvider): void {
  try {
    sessionStorage.setItem(PENDING_OAUTH_PROVIDER_KEY, provider);
  } catch {
    // Ignore storage errors
  }
}

export function getOAuthCallbackProvider(): OAuthProvider | null {
  const params = new URLSearchParams(window.location.search);
  if (!params.get('code')) {
    return null;
  }

  return parseOAuthProvider(params.get('state')) ?? getPendingOAuthProvider() ?? 'github';
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors
  }
}

function removeStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function clearLegacyKeys(): void {
  LEGACY_KEYS.forEach(removeStorage);
}

function normalizeVault(raw: unknown): UserSession['vault'] {
  const vault = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const normalized: UserSession['vault'] = {};

  for (const key of ['githubPat', 'gitlabToken', 'codebergToken', 'giteaToken'] as const) {
    const value = vault[key];
    if (typeof value === 'string' && value.trim()) {
      normalized[key] = value.trim();
    }
  }

  return normalized;
}

function normalizeSession(raw: unknown): UserSession | null {
  if (!raw || typeof raw !== 'object') return null;

  const record = raw as Record<string, unknown>;
  const profile =
    record.profile && typeof record.profile === 'object'
      ? (record.profile as UserProfile)
      : undefined;
  const username =
    typeof record.username === 'string' && record.username.trim()
      ? record.username.trim()
      : profile?.login || '';
  const avatarUrl =
    typeof record.avatarUrl === 'string' && record.avatarUrl.trim()
      ? record.avatarUrl.trim()
      : profile?.avatar_url || '';
  const plan = VALID_PLANS.includes(record.plan as PlanTier)
    ? (record.plan as PlanTier)
    : 'guest';
  const oauthToken =
    typeof record.oauthToken === 'string' && record.oauthToken.trim()
      ? record.oauthToken.trim()
      : undefined;

  return {
    username,
    avatarUrl,
    plan,
    ...(oauthToken ? { oauthToken } : {}),
    vault: normalizeVault(record.vault),
    ...(profile ? { profile } : {}),
    ...(record.gigachadVerified === true ? { gigachadVerified: true } : {}),
    ...(record.patronVerified === true ? { patronVerified: true } : {}),
  };
}

function hasSessionData(session: UserSession): boolean {
  return Boolean(
    session.oauthToken ||
      session.vault.githubPat ||
      session.vault.gitlabToken ||
      session.vault.codebergToken ||
      session.vault.giteaToken ||
      session.profile ||
      session.username ||
      session.avatarUrl ||
      session.plan !== 'guest' ||
      session.gigachadVerified ||
      session.patronVerified
  );
}

function reconcilePlan(session: UserSession): void {
  const hasToken = Boolean(
    session.oauthToken ||
      session.vault.githubPat ||
      session.vault.gitlabToken ||
      session.vault.codebergToken ||
      session.vault.giteaToken
  );
  if (!hasToken && session.plan === 'pro') {
    session.plan = 'guest';
  }
}

function createEmptySession(plan: PlanTier = 'guest'): UserSession {
  return { username: '', avatarUrl: '', plan, vault: {} };
}

function readLegacySession(): UserSession | null {
  const oauthToken = readStorage(OAUTH_TOKEN_KEY)?.trim() || undefined;
  const pat = readStorage(PAT_STORAGE_KEY)?.trim() || undefined;
  const profileRaw = readStorage(USER_PROFILE_KEY);
  const planRaw = readStorage(USER_PLAN_KEY) as PlanTier | null;
  const gigachad = readStorage(GIGACHAD_VERIFIED_KEY) === 'true';
  const patron = readStorage(PATRON_VERIFIED_KEY) === 'true';

  let profile: UserProfile | undefined;
  if (profileRaw) {
    try {
      profile = JSON.parse(profileRaw) as UserProfile;
    } catch {
      profile = undefined;
    }
  }

  const plan =
    planRaw && VALID_PLANS.includes(planRaw)
      ? planRaw
      : oauthToken || pat
        ? 'pro'
        : 'guest';

  if (!oauthToken && !pat && !profile && plan === 'guest' && !gigachad && !patron) {
    return null;
  }

  return {
    username: profile?.login || '',
    avatarUrl: profile?.avatar_url || '',
    plan,
    ...(oauthToken ? { oauthToken } : {}),
    vault: pat ? { githubPat: pat } : {},
    ...(profile ? { profile } : {}),
    ...(gigachad ? { gigachadVerified: true } : {}),
    ...(patron ? { patronVerified: true } : {}),
  };
}

function persistSession(session: UserSession): void {
  writeStorage(USER_SESSION_KEY, JSON.stringify(session));
  clearLegacyKeys();
}

/** Reads the unified session, migrating legacy per-key localStorage entries on first use. */
export function getUserSession(): UserSession | null {
  try {
    const raw = localStorage.getItem(USER_SESSION_KEY);
    if (raw) {
      const normalized = normalizeSession(JSON.parse(raw));
      if (normalized) return normalized;
    }
  } catch {
    // Fall through to legacy migration
  }

  const legacy = readLegacySession();
  if (legacy) persistSession(legacy);
  return legacy;
}

export function setUserSession(session: UserSession | null): void {
  if (!session) {
    removeStorage(USER_SESSION_KEY);
    clearLegacyKeys();
    return;
  }

  const normalized = normalizeSession(session);
  if (!normalized || !hasSessionData(normalized)) {
    removeStorage(USER_SESSION_KEY);
    clearLegacyKeys();
    return;
  }

  persistSession(normalized);
}

function updateUserSession(mutator: (session: UserSession) => void): void {
  const session = getUserSession() ?? createEmptySession();
  mutator(session);

  if (!hasSessionData(session)) {
    setUserSession(null);
    return;
  }

  setUserSession(session);
}

export function getPrivateRepoAccessEnabled(): boolean {
  try {
    return localStorage.getItem(PRIVATE_REPO_ACCESS_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setPrivateRepoAccessEnabled(enabled: boolean): void {
  try {
    if (enabled) {
      localStorage.setItem(PRIVATE_REPO_ACCESS_KEY, 'true');
    } else {
      localStorage.removeItem(PRIVATE_REPO_ACCESS_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getStoredOAuthToken(): string | null {
  return getUserSession()?.oauthToken || null;
}

export function setStoredOAuthToken(token: string | null): void {
  updateUserSession((session) => {
    if (token && token.trim()) {
      session.oauthToken = token.trim();
      if (session.plan === 'guest') session.plan = 'pro';
    } else {
      delete session.oauthToken;
      reconcilePlan(session);
    }
  });
}

export function getStoredPat(): string | null {
  return getUserSession()?.vault.githubPat || null;
}

export function setStoredPat(pat: string | null): void {
  updateUserSession((session) => {
    if (pat && pat.trim()) {
      session.vault.githubPat = pat.trim();
      if (session.plan === 'guest') session.plan = 'pro';
    } else {
      delete session.vault.githubPat;
      reconcilePlan(session);
    }
  });
}

/**
 * Attaches a PAT to the active session vault. The OAuth session stays intact;
 * the PAT simply wins at request time for private-org access.
 */
export function activatePat(token: string, enablePrivateAccess = false): void {
  setStoredPat(token);
  if (enablePrivateAccess) setPrivateRepoAccessEnabled(true);
}

export function getActiveToken(): string | null {
  return getStoredPat() || getStoredOAuthToken();
}

export function getAuthType(): 'oauth' | 'pat' | 'guest' {
  if (getStoredPat()) return 'pat';
  if (getStoredOAuthToken()) return 'oauth';
  return 'guest';
}

export function getVaultToken(
  platform: 'github' | 'gitlab' | 'codeberg' | 'gitea'
): string | null {
  const vault = getUserSession()?.vault;
  if (!vault) return null;

  switch (platform) {
    case 'github':
      return vault.githubPat || null;
    case 'gitlab':
      return vault.gitlabToken || null;
    case 'codeberg':
      return vault.codebergToken || null;
    case 'gitea':
      return vault.giteaToken || null;
  }
}

export function getStoredGitLabToken(): string | null {
  return getUserSession()?.vault.gitlabToken || null;
}

export function setStoredGitLabToken(token: string | null): void {
  updateUserSession((session) => {
    if (token && token.trim()) {
      session.vault.gitlabToken = token.trim();
      if (session.plan === 'guest') session.plan = 'pro';
    } else {
      delete session.vault.gitlabToken;
      reconcilePlan(session);
    }
  });
}

export function getStoredCodebergToken(): string | null {
  return getUserSession()?.vault.codebergToken || null;
}

export function setStoredCodebergToken(token: string | null): void {
  updateUserSession((session) => {
    if (token && token.trim()) {
      session.vault.codebergToken = token.trim();
      if (session.plan === 'guest') session.plan = 'pro';
    } else {
      delete session.vault.codebergToken;
      reconcilePlan(session);
    }
  });
}

export function getStoredGiteaToken(): string | null {
  return getUserSession()?.vault.giteaToken || null;
}

export function setStoredGiteaToken(token: string | null): void {
  updateUserSession((session) => {
    if (token && token.trim()) {
      session.vault.giteaToken = token.trim();
      if (session.plan === 'guest') session.plan = 'pro';
    } else {
      delete session.vault.giteaToken;
      reconcilePlan(session);
    }
  });
}

export function getStoredUserProfile(): UserProfile | null {
  const session = getUserSession();
  if (!session) return null;
  if (session.profile) return session.profile;
  if (session.username) {
    return {
      login: session.username,
      avatar_url: session.avatarUrl,
      html_url: `https://github.com/${session.username}`,
      name: null,
      bio: null,
      public_repos: 0,
    };
  }
  return null;
}

export function setStoredUserProfile(profile: UserProfile | null): void {
  updateUserSession((session) => {
    if (profile) {
      session.profile = profile;
      session.username = profile.login;
      session.avatarUrl = profile.avatar_url;
    } else {
      delete session.profile;
      session.username = '';
      session.avatarUrl = '';
    }
  });
}

export function getStoredGigachadVerified(): boolean {
  return getUserSession()?.gigachadVerified === true;
}

export function setStoredGigachadVerified(verified: boolean): void {
  updateUserSession((session) => {
    if (verified) {
      session.gigachadVerified = true;
    } else {
      delete session.gigachadVerified;
    }
  });
}

export function getStoredPatronVerified(): boolean {
  return getUserSession()?.patronVerified === true;
}

export function setStoredPatronVerified(verified: boolean): void {
  updateUserSession((session) => {
    if (verified) {
      session.patronVerified = true;
    } else {
      delete session.patronVerified;
    }
  });
}

export function getStoredPlan(): PlanTier {
  const session = getUserSession();
  if (session?.plan && session.plan !== 'guest') return session.plan;
  if (session && (session.oauthToken || Object.values(session.vault).some(Boolean))) return 'pro';
  return 'guest';
}

export function setStoredPlan(plan: PlanTier): void {
  updateUserSession((session) => {
    session.plan = VALID_PLANS.includes(plan) ? plan : 'guest';
  });
}

/**
 * Clears only GitHub credentials after a GitHub 401 while preserving tokens
 * for other connected platforms in the Vault.
 */
export function clearGitHubSession(): void {
  updateUserSession((session) => {
    delete session.oauthToken;
    delete session.vault.githubPat;
    delete session.profile;
    delete session.gigachadVerified;
    delete session.patronVerified;
    session.username = '';
    session.avatarUrl = '';

    if (session.plan === 'gigachad' || session.plan === 'patron') {
      session.plan = 'pro';
    }
    reconcilePlan(session);
  });
}

export function signOut(): void {
  setUserSession(null);
  setPrivateRepoAccessEnabled(false);
  clearPendingOAuthProvider();
  try {
    sessionStorage.removeItem(OAUTH_RETURN_URL_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function fetchGitHubUserProfile(token: string): Promise<UserProfile> {
  const res = await fetch('https://api.github.com/user', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github.v3+json',
    },
  });

  if (!res.ok) {
    if (res.status === 401) {
      clearGitHubSession();
    }
    throw new Error(`Failed to fetch GitHub profile (${res.status})`);
  }

  const data = await res.json();
  return {
    login: data.login,
    avatar_url: data.avatar_url,
    html_url: data.html_url,
    name: data.name || null,
    bio: data.bio || null,
    public_repos: data.public_repos || 0,
  };
}

interface OAuthTokenResult {
  token: string;
  scope: string;
  hasRepoScope: boolean;
}

interface OAuthTokenPayload {
  access_token?: string;
  token_type?: string;
  scope?: string;
  has_repo_scope?: boolean;
  error?: string;
  error_description?: string;
}

async function requestProviderToken(
  endpoint: string,
  code: string,
  redirectUri?: string
): Promise<OAuthTokenPayload> {
  const body: Record<string, string> = { code };
  if (redirectUri) {
    body.redirect_uri = redirectUri;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let errorMsg = 'OAuth exchange failed';
    let errorPayload: unknown = null;
    try {
      errorPayload = await res.json();
      const errData = errorPayload as OAuthTokenPayload;
      errorMsg = errData.error_description || errData.error || errorMsg;
    } catch {
      // JSON parse failed
    }
    console.error('OAuth token exchange failed:', {
      endpoint,
      status: res.status,
      statusText: res.statusText,
      response: errorPayload,
    });
    throw new Error(errorMsg);
  }

  const data: OAuthTokenPayload = await res.json();
  if (data.error) {
    throw new Error(data.error_description || data.error);
  }

  return data;
}

async function requestOAuthToken(code: string): Promise<OAuthTokenResult> {
  const data = await requestProviderToken('/api/auth/github', code);
  if (!data.access_token) {
    throw new Error('No access_token returned from OAuth endpoint');
  }

  const scope =
    typeof data.scope === 'string' && data.scope.trim() ? data.scope : OAUTH_SCOPE_STANDARD;
  const scopes = scope.split(/[,\s]+/).filter(Boolean);

  return {
    token: data.access_token,
    scope,
    hasRepoScope: Boolean(data.has_repo_scope) || scopes.includes('repo'),
  };
}

export async function exchangeOAuthCode(code: string): Promise<string> {
  return (await requestOAuthToken(code)).token;
}

export function buildGitHubOAuthUrl(
  clientId: string,
  redirectUri: string,
  privateRepoAccess = false,
): string {
  const scope = privateRepoAccess ? OAUTH_SCOPE_PRIVATE : OAUTH_SCOPE_STANDARD;
  return `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(
    clientId
  )}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(
    scope
  )}&state=github`;
}

export function buildGitLabOAuthUrl(
  clientId: string,
  redirectUri: string,
  scope = GITLAB_OAUTH_SCOPE
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    state: 'gitlab',
    scope,
  });
  return `https://gitlab.com/oauth/authorize?${params.toString()}`;
}

export function buildCodebergOAuthUrl(
  clientId: string,
  redirectUri: string,
  scope = CODEBERG_OAUTH_SCOPE
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    state: 'codeberg',
    scope,
  });
  return `https://codeberg.org/login/oauth/authorize?${params.toString()}`;
}

function storeOAuthReturnUrl(): void {
  try {
    sessionStorage.setItem(
      OAUTH_RETURN_URL_KEY,
      window.location.pathname + window.location.search
    );
  } catch {
    // Ignore storage errors
  }
}

export function initiateGitHubOAuth(
  clientId = GITHUB_CLIENT_ID,
  privateRepoAccess = getPrivateRepoAccessEnabled(),
): void {
  setPrivateRepoAccessEnabled(privateRepoAccess);
  storePendingOAuthProvider('github');
  storeOAuthReturnUrl();

  const redirectUri = window.location.origin + window.location.pathname;
  window.location.href = buildGitHubOAuthUrl(clientId, redirectUri, privateRepoAccess);
}

export function initiateGitLabOAuth(clientId = GITLAB_CLIENT_ID): boolean {
  if (!clientId) {
    return false;
  }

  storePendingOAuthProvider('gitlab');
  storeOAuthReturnUrl();
  const redirectUri = window.location.origin + window.location.pathname;
  window.location.href = buildGitLabOAuthUrl(clientId, redirectUri);
  return true;
}

export function initiateCodebergOAuth(clientId = CODEBERG_CLIENT_ID): boolean {
  if (!clientId) {
    return false;
  }

  storePendingOAuthProvider('codeberg');
  storeOAuthReturnUrl();
  const redirectUri = window.location.origin + window.location.pathname;
  window.location.href = buildCodebergOAuthUrl(clientId, redirectUri);
  return true;
}

/**
 * Starts the one-click OAuth upgrade for private repository access.
 * The pre-redirect URL is stored so the callback can re-inspect the same repo.
 */
export function initiatePrivateOAuth(clientId = GITHUB_CLIENT_ID): void {
  initiateGitHubOAuth(clientId, true);
}

function restoreOAuthReturnUrl(): void {
  try {
    const stored = sessionStorage.getItem(OAUTH_RETURN_URL_KEY);
    if (!stored) return;
    sessionStorage.removeItem(OAUTH_RETURN_URL_KEY);

    const target = new URL(stored, window.location.origin);
    if (target.origin !== window.location.origin) return;
    window.history.replaceState({}, document.title, target.pathname + target.search);
  } catch {
    // Ignore storage errors
  }
}

export interface OAuthCallbackResult {
  provider: OAuthProvider;
  token: string;
  profile?: UserProfile;
}

export async function handleOAuthCallback(): Promise<OAuthCallbackResult | null> {
  const urlParams = new URLSearchParams(window.location.search);
  const code = urlParams.get('code');
  const provider = getOAuthCallbackProvider();

  if (!code || !provider) {
    clearPendingOAuthProvider();
    return null;
  }

  // Clean code from URL immediately without refreshing or re-submitting code on page refresh
  const url = new URL(window.location.href);
  url.searchParams.delete('code');
  url.searchParams.delete('state');
  const cleanSearch = url.searchParams.toString();
  const cleanPath = window.location.pathname + (cleanSearch ? `?${cleanSearch}` : '');
  window.history.replaceState({}, document.title, cleanPath);

  try {
    if (provider === 'gitlab' || provider === 'codeberg') {
      const endpoint = provider === 'gitlab' ? '/api/auth/gitlab' : '/api/auth/codeberg';
      const redirectUri = window.location.origin + window.location.pathname;
      const tokenData = await requestProviderToken(endpoint, code, redirectUri);

      if (!tokenData.access_token) {
        throw new Error(`No access_token returned from ${provider} OAuth endpoint`);
      }

      if (provider === 'gitlab') {
        setStoredGitLabToken(tokenData.access_token);
      } else {
        setStoredCodebergToken(tokenData.access_token);
      }

      restoreOAuthReturnUrl();
      return { provider, token: tokenData.access_token };
    }

    const { token, hasRepoScope } = await requestOAuthToken(code);
    setStoredOAuthToken(token);

    const profile = await fetchGitHubUserProfile(token);
    setStoredUserProfile(profile);
    setPrivateRepoAccessEnabled(hasRepoScope);

    // Default plan for signed in OAuth user is 'pro' unless already patron or gigachad
    if (getStoredPlan() === 'guest') {
      setStoredPlan('pro');
    }

    restoreOAuthReturnUrl();
    return { provider: 'github', token, profile };
  } catch (err) {
    console.error('OAuth callback error:', err);
    throw err;
  } finally {
    clearPendingOAuthProvider();
  }
}
