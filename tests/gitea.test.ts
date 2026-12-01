import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GiteaDriver } from '../src/api/gitea';
import { getEffectiveGiteaToken } from '../src/api/tokens';
import { setStoredGiteaToken } from '../src/utils/auth';

const repo = {
  name: 'tea',
  full_name: 'gitea/tea',
  description: 'A command line tool to interact with Gitea servers',
  private: false,
  size: 66576,
  stars_count: 280,
  forks_count: 151,
  open_issues_count: 12,
  watchers_count: 76,
  default_branch: 'main',
  updated_at: '2026-10-29T21:06:27Z',
  html_url: 'https://gitea.com/gitea/tea',
  website: 'https://gitea.com/gitea/cli',
  avatar_url: 'https://gitea.com/repo-avatars/550.png',
  licenses: ['MIT'],
  owner: {
    login: 'gitea',
    avatar_url: 'https://gitea.com/avatars/gitea.png',
  },
};

const languages = { Go: 900000, Shell: 100000 };

describe('GiteaDriver', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes a Gitea repository and languages response', async () => {
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => repo })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    const result = await new GiteaDriver().fetchRepo('gitea', 'tea');

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      'https://gitea.com/api/v1/repos/gitea/tea',
      expect.objectContaining({ headers: { Accept: 'application/json' } })
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      'https://gitea.com/api/v1/repos/gitea/tea/languages',
      expect.any(Object)
    );

    expect(result).toMatchObject({
      platform: 'gitea',
      owner: 'gitea',
      repo: 'tea',
      name: 'tea',
      description: 'A command line tool to interact with Gitea servers',
      isPrivate: false,
      sizeRawKb: 66576,
      stars: 280,
      forks: 151,
      openIssues: 12,
      watchers: 76,
      license: 'MIT',
      defaultBranch: 'main',
      lastPushed: '2026-10-29T21:06:27Z',
      languages,
      zipDownloadUrl: 'https://gitea.com/gitea/tea/archive/main.zip',
      shallowCloneUrl: 'https://gitea.com/gitea/tea.git',
      htmlUrl: 'https://gitea.com/gitea/tea',
      avatarUrl: repo.owner.avatar_url,
      homepage: 'https://gitea.com/gitea/cli',
    });
  });

  it('sends a vault Gitea token when present', async () => {
    setStoredGiteaToken('gitea-vault-token');
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => repo })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    await new GiteaDriver().fetchRepo('gitea', 'tea');

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'token gitea-vault-token',
        }),
      })
    );
  });

  it('marks private Gitea repositories as private', async () => {
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ...repo, private: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    const result = await new GiteaDriver().fetchRepo('gitea', 'tea');
    expect(result.isPrivate).toBe(true);
  });

  it('maps 404 responses to a not-found PlatformApiError', async () => {
    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      headers: new Headers(),
    });

    await expect(new GiteaDriver().fetchRepo('missing', 'repo')).rejects.toMatchObject({
      platform: 'gitea',
      status: 404,
      isNotFound: true,
      isRateLimit: false,
    });
  });

  it('clears an invalid Gitea token from the vault on 401', async () => {
    setStoredGiteaToken('gitea-expired');
    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      headers: new Headers(),
    });

    await expect(new GiteaDriver().fetchRepo('gitea', 'tea')).rejects.toMatchObject({
      platform: 'gitea',
      status: 401,
    });
    expect(getEffectiveGiteaToken()).toBeNull();
  });

  it('maps network failures to a PlatformApiError', async () => {
    (fetch as any).mockRejectedValueOnce(new Error('offline'));

    await expect(new GiteaDriver().fetchRepo('gitea', 'tea')).rejects.toMatchObject({
      platform: 'gitea',
      status: 0,
    });
  });
});

describe('GiteaDriver custom host', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds API, archive, and clone URLs from a self-hosted host', async () => {
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => repo })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    const result = await new GiteaDriver().fetchRepo(
      'blender',
      'blender',
      undefined,
      'projects.blender.org'
    );

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      'https://projects.blender.org/api/v1/repos/blender/blender',
      expect.any(Object)
    );
    expect(result).toMatchObject({
      platform: 'gitea',
      host: 'projects.blender.org',
      zipDownloadUrl: 'https://projects.blender.org/gitea/tea/archive/main.zip',
      shallowCloneUrl: 'https://projects.blender.org/gitea/tea.git',
    });
  });
});
