import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GitLabDriver } from '../src/api/gitlab';
import { getEffectiveGitLabToken } from '../src/api/tokens';
import { setStoredGitLabToken } from '../src/utils/auth';
import { formatRepoSize } from '../src/utils/formatters';

const project = {
  id: 42,
  name: 'GitLab',
  path: 'gitlab',
  path_with_namespace: 'gitlab-org/gitlab',
  description: 'GitLab is an open source end-to-end software development platform.',
  visibility: 'public',
  web_url: 'https://gitlab.com/gitlab-org/gitlab',
  avatar_url: 'https://gitlab.com/uploads/-/system/project/avatar/42/gitlab.png',
  default_branch: 'master',
  last_activity_at: '2025-02-01T10:00:00Z',
  star_count: 39000,
  forks_count: 9000,
  open_issues_count: 120,
  statistics: { repository_size: 1048576 },
  namespace: {
    full_path: 'gitlab-org',
    avatar_url: 'https://gitlab.com/uploads/-/system/group/avatar/1/gitlab.png',
  },
  license: { name: 'MIT License', spdx_identifier: 'MIT' },
};

const languages = { Ruby: 70.5, JavaScript: 20.25, 'Vue': 9.25 };

describe('GitLabDriver', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes a GitLab project and languages response', async () => {
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => project })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    const result = await new GitLabDriver().fetchRepo('gitlab-org', 'gitlab');

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      'https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab?statistics=true',
      expect.objectContaining({ headers: { Accept: 'application/json' } })
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      'https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab/languages',
      expect.any(Object)
    );

    expect(result).toMatchObject({
      platform: 'gitlab',
      owner: 'gitlab-org',
      repo: 'gitlab',
      name: 'GitLab',
      isPrivate: false,
      sizeRawKb: 1024,
      stars: 39000,
      forks: 9000,
      openIssues: 120,
      license: 'MIT',
      defaultBranch: 'master',
      lastPushed: '2025-02-01T10:00:00Z',
      languages,
      zipDownloadUrl:
        'https://gitlab.com/gitlab-org/gitlab/-/archive/master/gitlab-master.zip',
      shallowCloneUrl: 'https://gitlab.com/gitlab-org/gitlab.git',
      htmlUrl: 'https://gitlab.com/gitlab-org/gitlab',
      avatarUrl: project.avatar_url,
    });
  });

  it('URL-encodes nested GitLab project paths', async () => {
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => project })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    await new GitLabDriver().fetchRepo('group/subgroup', 'project');

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      'https://gitlab.com/api/v4/projects/group%2Fsubgroup%2Fproject?statistics=true',
      expect.any(Object)
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      'https://gitlab.com/api/v4/projects/group%2Fsubgroup%2Fproject/languages',
      expect.any(Object)
    );
  });

  it('uses a Bearer header for 64-character OAuth access tokens', async () => {
    const oauthToken = 'a'.repeat(64);
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => project })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    await new GitLabDriver().fetchRepo('gitlab-org', 'gitlab', oauthToken);

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${oauthToken}` }),
      })
    );
  });

  it('converts repository_size bytes to KB before formatting', async () => {
    (fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ...project, statistics: { repository_size: 5242880 } }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    const result = await new GitLabDriver().fetchRepo('gitlab-org', 'gitlab');

    expect(result.sizeRawKb).toBe(5120);
    expect(formatRepoSize(result.sizeRawKb).formattedString).toBe('5.00 MB');
  });

  it('reads an accurate open issue count from the X-Total header', async () => {
    (fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ...project, open_issues_count: undefined }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => languages })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'X-Total': '49328' }),
        json: async () => [],
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'X-Total': '120' }),
        json: async () => [],
      });

    const result = await new GitLabDriver().fetchRepo('gitlab-org', 'gitlab');
    expect(result.openIssues).toBe(49328);
    expect(fetch).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('/issues?state=opened&per_page=1'),
      expect.any(Object)
    );
  });

  it('pulls the GitLab token from the session vault', async () => {
    setStoredGitLabToken('glpat-vault-token');
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => project })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    await new GitLabDriver().fetchRepo('gitlab-org', 'gitlab');

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('/projects/gitlab-org%2Fgitlab'),
      expect.objectContaining({
        headers: expect.objectContaining({ 'PRIVATE-TOKEN': 'glpat-vault-token' }),
      })
    );
  });

  it('prefers an explicit token override over the vault token', async () => {
    setStoredGitLabToken('glpat-vault-token');
    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => project })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    await new GitLabDriver().fetchRepo('gitlab-org', 'gitlab', 'glpat-override');

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({ 'PRIVATE-TOKEN': 'glpat-override' }),
      })
    );
  });

  it('marks non-public GitLab projects as private', async () => {
    (fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ...project, visibility: 'private' }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => languages });

    const result = await new GitLabDriver().fetchRepo('gitlab-org', 'gitlab');
    expect(result.isPrivate).toBe(true);
  });

  it('maps 404 responses to a not-found PlatformApiError', async () => {
    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      headers: new Headers(),
    });

    await expect(new GitLabDriver().fetchRepo('missing', 'repo')).rejects.toMatchObject({
      platform: 'gitlab',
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

    await expect(new GitLabDriver().fetchRepo('group', 'repo')).rejects.toMatchObject({
      platform: 'gitlab',
      status: 429,
      isRateLimit: true,
    });
  });

  it('clears an invalid GitLab token from the vault on 401', async () => {
    setStoredGitLabToken('glpat-expired');
    (fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      headers: new Headers(),
    });

    await expect(new GitLabDriver().fetchRepo('group', 'repo')).rejects.toMatchObject({
      platform: 'gitlab',
      status: 401,
    });
    expect(getEffectiveGitLabToken()).toBeNull();
  });

  it('maps network failures to a PlatformApiError', async () => {
    (fetch as any).mockRejectedValueOnce(new Error('offline'));

    await expect(new GitLabDriver().fetchRepo('group', 'repo')).rejects.toMatchObject({
      platform: 'gitlab',
      status: 0,
    });
  });
});

describe('GitLabDriver custom host', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds API, archive, and clone URLs from a self-hosted host', async () => {
    const customProject = {
      ...project,
      path: 'linux',
      path_with_namespace: 'archlinux/packaging/packages/linux',
      web_url: 'https://gitlab.archlinux.org/archlinux/packaging/packages/linux',
    };

    (fetch as any)
      .mockResolvedValueOnce({ ok: true, json: async () => customProject })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ C: 100000 }) });

    const result = await new GitLabDriver().fetchRepo(
      'archlinux/packaging/packages',
      'linux',
      undefined,
      'gitlab.archlinux.org'
    );

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      'https://gitlab.archlinux.org/api/v4/projects/archlinux%2Fpackaging%2Fpackages%2Flinux?statistics=true',
      expect.any(Object)
    );
    expect(result).toMatchObject({
      platform: 'gitlab',
      host: 'gitlab.archlinux.org',
      owner: 'gitlab-org',
      repo: 'linux',
      zipDownloadUrl:
        'https://gitlab.archlinux.org/archlinux/packaging/packages/linux/-/archive/master/linux-master.zip',
      shallowCloneUrl: 'https://gitlab.archlinux.org/archlinux/packaging/packages/linux.git',
    });
  });
});
