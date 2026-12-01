import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CodebergDriver } from '../src/api/codeberg';
import { getEffectiveCodebergToken } from '../src/api/tokens';
import { setStoredCodebergToken } from '../src/utils/auth';

const repo = {
  name: 'forgejo',
  full_name: 'forgejo/forgejo',
  description: 'Beyond coding. We forge.',
  private: false,
  size: 2048,
  stars_count: 12000,
  forks_count: 900,
  open_issues_count: 350,
  watchers_count: 80,
  default_branch: 'forgejo',
  updated_at: '2025-03-01T12:00:00Z',
  html_url: 'https://codeberg.org/forgejo/forgejo',
  website: 'https://forgejo.org',
  license: { name: 'GPL-3.0-or-later', spdx_id: 'GPL-3.0-or-later' },
  owner: {
    login: 'forgejo',
    avatar_url: 'https://codeberg.org/avatars/forgejo.png',
  },
};

const languages = { Go: 900000, JavaScript: 100000 };

describe('CodebergDriver', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes a Codeberg/Forgejo repository and languages response', async () => {
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => repo })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    const result = await new CodebergDriver().fetchRepo('forgejo', 'forgejo');

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      'https://codeberg.org/api/v1/repos/forgejo/forgejo',
      expect.objectContaining({ headers: { Accept: 'application/json' } })
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      'https://codeberg.org/api/v1/repos/forgejo/forgejo/languages',
      expect.any(Object)
    );

    expect(result).toMatchObject({
      platform: 'codeberg',
      owner: 'forgejo',
      repo: 'forgejo',
      name: 'forgejo',
      description: 'Beyond coding. We forge.',
      isPrivate: false,
      sizeRawKb: 2048,
      stars: 12000,
      forks: 900,
      openIssues: 350,
      watchers: 80,
      license: 'GPL-3.0-or-later',
      defaultBranch: 'forgejo',
      lastPushed: '2025-03-01T12:00:00Z',
      languages,
      zipDownloadUrl: 'https://codeberg.org/forgejo/forgejo/archive/forgejo.zip',
      shallowCloneUrl: 'https://codeberg.org/forgejo/forgejo.git',
      htmlUrl: 'https://codeberg.org/forgejo/forgejo',
      avatarUrl: repo.owner.avatar_url,
      homepage: 'https://forgejo.org',
    });
  });

  it('pulls the Codeberg token from the session vault', async () => {
    setStoredCodebergToken('codeberg-vault-token');
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => repo })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    await new CodebergDriver().fetchRepo('forgejo', 'forgejo');

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      'https://codeberg.org/api/v1/repos/forgejo/forgejo',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'token codeberg-vault-token',
        }),
      })
    );
  });

  it('prefers an explicit token override over the vault token', async () => {
    setStoredCodebergToken('codeberg-vault-token');
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => repo })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    await new CodebergDriver().fetchRepo('forgejo', 'forgejo', 'codeberg-override');

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'token codeberg-override' }),
      })
    );
  });

  it('marks private Codeberg repositories as private', async () => {
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ...repo, private: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    const result = await new CodebergDriver().fetchRepo('forgejo', 'forgejo');
    expect(result.isPrivate).toBe(true);
  });

  it('maps 404 responses to a not-found PlatformApiError', async () => {
    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      headers: new Headers(),
    });

    await expect(new CodebergDriver().fetchRepo('missing', 'repo')).rejects.toMatchObject({
      platform: 'codeberg',
      status: 404,
      isNotFound: true,
      isRateLimit: false,
    });
  });

  it('maps 429 responses to a rate-limit PlatformApiError', async () => {
    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 429,
      statusText: 'Too Many Requests',
      headers: new Headers(),
    });

    await expect(new CodebergDriver().fetchRepo('owner', 'repo')).rejects.toMatchObject({
      platform: 'codeberg',
      status: 429,
      isRateLimit: true,
    });
  });

  it('clears an invalid Codeberg token from the vault on 401', async () => {
    setStoredCodebergToken('codeberg-expired');
    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      headers: new Headers(),
    });

    await expect(new CodebergDriver().fetchRepo('owner', 'repo')).rejects.toMatchObject({
      platform: 'codeberg',
      status: 401,
    });
    expect(getEffectiveCodebergToken()).toBeNull();
  });

  it('maps network failures to a PlatformApiError', async () => {
    (fetch as any).mockRejectedValueOnce(new Error('offline'));

    await expect(new CodebergDriver().fetchRepo('owner', 'repo')).rejects.toMatchObject({
      platform: 'codeberg',
      status: 0,
    });
  });
});
