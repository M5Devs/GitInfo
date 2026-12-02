import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const html = readFileSync('index.html', 'utf8');

describe('Token Vault prefill markup', () => {
  it('renders every token link with safe new-tab attributes', () => {
    for (const id of [
      'vault-github-prefill-btn',
      'vault-gitlab-prefill-btn',
      'vault-codeberg-prefill-btn',
      'vault-gitea-prefill-btn',
    ]) {
      const anchor = html.match(new RegExp(`<a[^>]+id="${id}"[^>]*>`))?.[0] || '';
      expect(anchor).toContain('target="_blank"');
      expect(anchor).toContain('rel="noopener noreferrer"');
    }
  });

  it('uses the requested button labels and token URLs', () => {
    expect(html).toContain('⚡ Pre-fill GitHub Token (repo scope)');
    expect(html).toContain(
      'https://github.com/settings/tokens/new?description=GitInfo+Token&amp;scopes=repo'
    );
    expect(html).toContain('⚡ Pre-fill GitLab Token (read_api scope)');
    expect(html).toContain(
      'https://gitlab.com/-/user_settings/personal_access_tokens?name=GitInfo+Token&amp;scopes=read_api,read_repository'
    );
    expect(html).toContain('⚡ Open Codeberg Access Tokens');
    expect(html).toContain('https://codeberg.org/user/settings/applications');
    expect(html).toContain('id="vault-gitea-host-input"');
    expect(html).toContain('https://gitea.com/user/settings/applications');
  });
});
