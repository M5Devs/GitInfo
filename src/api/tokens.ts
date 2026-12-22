import { getUserSession, getStoredPat, getStoredOAuthToken } from '../utils/auth';
import type { Platform } from './types';

/**
 * Central token resolvers for each platform. A user-supplied PAT wins over
 * OAuth for GitHub because organizations often require a personal token.
 */
export function getEffectiveGitHubToken(): string | null {
  const session = getUserSession();
  const pat = session?.vault.githubPat || getStoredPat();
  if (pat) return pat;
  return session?.oauthToken || getStoredOAuthToken();
}

export function getEffectiveGitLabToken(): string | null {
  return getUserSession()?.vault.gitlabToken || null;
}

export function getEffectiveCodebergToken(): string | null {
  return getUserSession()?.vault.codebergToken || null;
}

export function getEffectiveGiteaToken(): string | null {
  return getUserSession()?.vault.giteaToken || null;
}

export function getEffectivePlatformToken(platform: Platform): string | null {
  switch (platform) {
    case 'github':
      return getEffectiveGitHubToken();
    case 'gitlab':
      return getEffectiveGitLabToken();
    case 'codeberg':
      return getEffectiveCodebergToken();
    case 'gitea':
      return getEffectiveGiteaToken();
    case 'gerrit':
      return null;
  }
}
