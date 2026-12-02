import type { OAuthProvider } from './auth';

const PROVIDER_LABELS: Record<OAuthProvider, string> = {
  github: 'GitHub',
  gitlab: 'GitLab',
  codeberg: 'Codeberg',
};

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }
  return 'Unknown error';
}

export function oauthConnectingMessage(provider: OAuthProvider): string {
  return `🔄 Connecting your ${PROVIDER_LABELS[provider]} account...`;
}

export function oauthSuccessMessage(provider: OAuthProvider): string {
  return `✅ Successfully connected ${PROVIDER_LABELS[provider]} account!`;
}

export function oauthFailureMessage(provider: OAuthProvider, error: unknown): string {
  return `❌ ${PROVIDER_LABELS[provider]} OAuth Failed: ${getErrorMessage(error)}`;
}
