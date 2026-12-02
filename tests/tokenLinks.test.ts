import { describe, expect, it } from 'vitest';
import {
  CODEBERG_PAT_PREFILL_URL,
  GITHUB_PAT_PREFILL_URL,
  GITLAB_PAT_PREFILL_URL,
  getGiteaPatPrefillUrl,
} from '../src/utils/tokenLinks';

describe('Token creation links', () => {
  it('exposes pre-configured PAT links for each hosted platform', () => {
    expect(GITHUB_PAT_PREFILL_URL).toBe(
      'https://github.com/settings/tokens/new?description=GitInfo+Token&scopes=repo'
    );
    expect(GITLAB_PAT_PREFILL_URL).toBe(
      'https://gitlab.com/-/user_settings/personal_access_tokens?name=GitInfo+Token&scopes=read_api,read_repository'
    );
    expect(CODEBERG_PAT_PREFILL_URL).toBe('https://codeberg.org/user/settings/applications');
  });

  it('builds a dynamic Gitea token URL from a custom host', () => {
    expect(getGiteaPatPrefillUrl('projects.blender.org')).toBe(
      'https://projects.blender.org/user/settings/applications'
    );
    expect(getGiteaPatPrefillUrl('https://projects.blender.org/')).toBe(
      'https://projects.blender.org/user/settings/applications'
    );
    expect(getGiteaPatPrefillUrl('https://projects.blender.org/some/path')).toBe(
      'https://projects.blender.org/user/settings/applications'
    );
    expect(getGiteaPatPrefillUrl()).toBe('https://gitea.com/user/settings/applications');
  });
});
