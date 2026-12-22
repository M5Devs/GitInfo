import type { Platform } from '../api/types';
import { getGerritBrand, isGoogleSourceHost } from './gerritHosts';

export type AuthType = 'oauth' | 'pat' | 'guest';
export type InspectionErrorKind = 'notFound' | 'forbidden' | 'rateLimit' | 'generic';

const VISIBILITY_BASE = 'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] w-fit mt-1';
const PLATFORM_BADGE_BASE = 'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] w-fit';

const PLATFORM_LABELS: Record<Platform, string> = {
  github: 'GitHub',
  gitlab: 'GitLab',
  codeberg: 'Codeberg',
  gitea: 'Gitea',
  gerrit: 'Gerrit',
};

export interface PlatformBadge {
  label: string;
  className: string;
}

export function getPlatformBadge(platform: Platform, host?: string): PlatformBadge {
  if (platform === 'gerrit') {
    if (isGoogleSourceHost(host)) {
      return {
        label: '🤖 GoogleSource',
        className: `${PLATFORM_BADGE_BASE} font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30`,
      };
    }

    const brand = getGerritBrand(host);
    return {
      label: `${brand.emoji} ${brand.label}`,
      className: `${PLATFORM_BADGE_BASE} font-semibold bg-violet-500/15 text-violet-300 border border-violet-500/30`,
    };
  }

  if (platform === 'gitlab') {
    return {
      label: '🦊 GitLab',
      className: `${PLATFORM_BADGE_BASE} font-semibold bg-orange-500/15 text-orange-300 border border-orange-500/30`,
    };
  }

  if (platform === 'codeberg') {
    return {
      label: '🏔️ Codeberg',
      className: `${PLATFORM_BADGE_BASE} font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30`,
    };
  }

  if (platform === 'gitea') {
    return {
      label: '🍵 Gitea',
      className: `${PLATFORM_BADGE_BASE} font-semibold bg-teal-500/15 text-teal-300 border border-teal-500/30`,
    };
  }

  return {
    label: '🐙 GitHub',
    className: `${PLATFORM_BADGE_BASE} font-semibold bg-slate-800 text-slate-200 border border-slate-600`,
  };
}

export function applyPlatformBadge(
  element: HTMLElement | null,
  platform: Platform,
  host?: string
): void {
  if (!element) return;
  const badge = getPlatformBadge(platform, host);
  element.textContent = badge.label;
  element.className = badge.className;
}

export interface RepoVisibilityBadge {
  label: string;
  className: string;
  isPrivate: boolean;
}

export function getRepoVisibilityBadge(isPrivate: boolean): RepoVisibilityBadge {
  if (isPrivate) {
    return {
      isPrivate: true,
      label: '🔒 Private Repository (Authorized Access)',
      className: `${VISIBILITY_BASE} font-bold bg-amber-500/15 text-amber-200 border border-amber-400/50 shadow-[0_0_14px_rgba(251,191,36,0.45)]`,
    };
  }

  return {
    isPrivate: false,
    label: 'Public Repository',
    className: `${VISIBILITY_BASE} font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-500/20`,
  };
}

export function applyRepoVisibilityBadge(element: HTMLElement | null, isPrivate: boolean): void {
  if (!element) return;
  const badge = getRepoVisibilityBadge(isPrivate);
  element.textContent = badge.label;
  element.className = badge.className;
}

export const PRIVATE_REPO_MESSAGE =
  'Repository not found or private. If this is a restricted repo like EpicGames/UnrealEngine, use the options below.';

export const PRIVATE_REPO_ACTION_LABEL = 'Sign In with Private Access (1-Click)';

export { GITHUB_PAT_PREFILL_URL } from './tokenLinks';

export const SAML_SSO_NOTE =
  "If inspecting an organization repo (like Epic Games), make sure you hit 'Grant' next to the organization on GitHub's authorization screen.";

/** @deprecated Use PRIVATE_REPO_MESSAGE. */
export const REPOSITORY_NOT_FOUND_GUIDANCE = PRIVATE_REPO_MESSAGE;

export function getNotFoundActionLabel(_authType: AuthType): string {
  return PRIVATE_REPO_ACTION_LABEL;
}

export interface ErrorPresentation {
  title: string;
  message: string;
  actionLabel: string;
  showAction: boolean;
  showSamlNote: boolean;
  actionTone: 'amber' | 'indigo';
}

export function getErrorPresentation(
  kind: InspectionErrorKind,
  _authType: AuthType,
  message = '',
  platform: Platform = 'github',
): ErrorPresentation {
  if (kind === 'notFound' || kind === 'forbidden') {
    if (platform === 'gerrit') {
      return {
        title: 'Gerrit Project or Not Found',
        message:
          'The Gerrit project could not be found. Check the project path or whether the instance requires sign-in.',
        actionLabel: '',
        showAction: false,
        showSamlNote: false,
        actionTone: 'indigo',
      };
    }

    if (platform !== 'github') {
      const label = PLATFORM_LABELS[platform];
      return {
        title: `Private ${label} Repository or Not Found`,
        message: `Repository not found or private. Add a ${label} personal access token in the Vault to inspect it.`,
        actionLabel: 'Open Token Vault',
        showAction: true,
        showSamlNote: false,
        actionTone: 'amber',
      };
    }

    return {
      title: 'Private Repository or Not Found',
      message: PRIVATE_REPO_MESSAGE,
      actionLabel: PRIVATE_REPO_ACTION_LABEL,
      showAction: true,
      showSamlNote: true,
      actionTone: 'amber',
    };
  }

  if (kind === 'rateLimit') {
    if (platform === 'gerrit') {
      return {
        title: 'Gerrit API Rate Limit Exceeded',
        message,
        actionLabel: '',
        showAction: false,
        showSamlNote: false,
        actionTone: 'indigo',
      };
    }

    if (platform !== 'github') {
      const label = PLATFORM_LABELS[platform];
      return {
        title: `${label} API Rate Limit Exceeded`,
        message,
        actionLabel: 'Open Token Vault',
        showAction: true,
        showSamlNote: false,
        actionTone: 'indigo',
      };
    }

    return {
      title: 'API Rate Limit Exceeded',
      message,
      actionLabel: 'Sign In with GitHub (5,000 req/hr)',
      showAction: true,
      showSamlNote: false,
      actionTone: 'indigo',
    };
  }

  return {
    title: 'Inspection Failed',
    message,
    actionLabel: '',
    showAction: false,
    showSamlNote: false,
    actionTone: 'indigo',
  };
}
