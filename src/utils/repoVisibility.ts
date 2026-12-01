export type AuthType = 'oauth' | 'pat' | 'guest';
export type InspectionErrorKind = 'notFound' | 'rateLimit' | 'generic';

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

export const REPOSITORY_NOT_FOUND_GUIDANCE =
  'Repository not found or private. If this is a private/organization repository (like EpicGames/UnrealEngine), ensure you are signed in with an authorized account and have granted private repo permissions.';

export function getNotFoundActionLabel(authType: AuthType): string {
  return authType === 'oauth'
    ? 'Re-authorize with Private Scope'
    : 'Add Token with Private Access';
}

export interface ErrorPresentation {
  title: string;
  message: string;
  actionLabel: string;
  showAction: boolean;
  actionTone: 'amber' | 'indigo';
}

export function getErrorPresentation(
  kind: InspectionErrorKind,
  authType: AuthType,
  message = '',
): ErrorPresentation {
  if (kind === 'notFound') {
    return {
      title: 'Repository Not Found or Private',
      message: REPOSITORY_NOT_FOUND_GUIDANCE,
      actionLabel: getNotFoundActionLabel(authType),
      showAction: true,
      actionTone: 'amber',
    };
  }

  if (kind === 'rateLimit') {
    return {
      title: 'API Rate Limit Exceeded',
      message,
      actionLabel: 'Add Personal Access Token',
      showAction: true,
      actionTone: 'indigo',
    };
  }

  return {
    title: 'Inspection Failed',
    message,
    actionLabel: '',
    showAction: false,
    actionTone: 'indigo',
  };
}
