export const GITHUB_PAT_PREFILL_URL =
  'https://github.com/settings/tokens/new?description=GitInfo+Token&scopes=repo';

export const GITLAB_PAT_PREFILL_URL =
  'https://gitlab.com/-/user_settings/personal_access_tokens?name=GitInfo+Token&scopes=read_api,read_repository';

export const CODEBERG_PAT_PREFILL_URL = 'https://codeberg.org/user/settings/applications';

export function getGiteaPatPrefillUrl(customHost?: string): string {
  const host = (customHost || 'gitea.com')
    .trim()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .replace(/\/+$/g, '');

  return `https://${host}/user/settings/applications`;
}
