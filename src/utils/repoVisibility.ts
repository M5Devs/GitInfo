export type AuthType = 'oauth' | 'pat' | 'guest';
export type InspectionErrorKind = 'notFound' | 'forbidden' | 'rateLimit' | 'generic';

const VISIBILITY_BASE = 'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] w-fit mt-1';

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

export const GITHUB_PAT_PREFILL_URL =
  'https://github.com/settings/tokens/new?description=GitInfo+Private+Inspector&scopes=repo';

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
): ErrorPresentation {
  if (kind === 'notFound' || kind === 'forbidden') {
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
