import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CORS_PROXY_FALLBACK_MESSAGE,
  CorsProxyError,
  buildProxyUrl,
  fetchWithCorsFallback,
} from '../src/api/corsProxy';
import { CodebergDriver } from '../src/api/codeberg';
import { GerritDriver } from '../src/api/gerrit';
import { GitLabDriver } from '../src/api/gitlab';

const gitlabProject = {
  id: 1,
  name: 'linux',
  path: 'linux',
  path_with_namespace: 'archlinux/linux',
  description: 'Arch Linux kernel',
  visibility: 'public',
  web_url: 'https://gitlab.archlinux.org/archlinux/linux',
  avatar_url: null,
  default_branch: 'master',
  last_activity_at: '2026-01-01T00:00:00Z',
  star_count: 10,
  forks_count: 2,
  open_issues_count: 3,
  statistics: { repository_size: 1048576 },
  namespace: { full_path: 'archlinux' },
  license: { name: 'GPL-2.0' },
};

const codebergRepo = {
  name: 'blender',
  full_name: 'blender/blender',
  description: 'Blender',
  private: false,
  size: 2048,
  stars_count: 10,
  forks_count: 2,
  open_issues_count: 3,
  default_branch: 'main',
  updated_at: '2026-01-01T00:00:00Z',
  html_url: 'https://projects.blender.org/blender/blender',
  owner: { login: 'blender', avatar_url: '' },
};

function json(body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('fetchWithCorsFallback', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the direct response when the browser request succeeds', async () => {
    const direct = json({ ok: true });
    const fetchMock = vi.mocked(fetch).mockResolvedValueOnce(direct);

    await expect(fetchWithCorsFallback('https://example.com/api/v1/repos/a/b')).resolves.toBe(
      direct
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries through /api/proxy after a CORS/network failure', async () => {
    const target = 'https://projects.blender.org/api/v1/repos/blender/blender';
    const proxied = json({ ok: true });
    const fetchMock = vi
      .mocked(fetch)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(proxied);

    await expect(fetchWithCorsFallback(target)).resolves.toBe(proxied);
    expect(fetchMock.mock.calls[1][0]).toBe(buildProxyUrl(target));
  });

  it('throws CorsProxyError when direct and proxy requests both fail', async () => {
    vi.mocked(fetch)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Proxy failed'));

    await expect(fetchWithCorsFallback('https://example.com/api/v1/repos/a/b')).rejects.toBeInstanceOf(
      CorsProxyError
    );
  });

  it('throws CorsProxyError when the proxy marks the request as failed', async () => {
    vi.mocked(fetch)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'blocked' }), {
          status: 403,
          headers: { 'X-GitInfo-Proxy-Error': '1' },
        })
      );

    await expect(fetchWithCorsFallback('https://example.com/api/v1/repos/a/b')).rejects.toBeInstanceOf(
      CorsProxyError
    );
  });
});

describe('driver CORS fallback', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads GitLab metadata through the proxy when the direct request is blocked', async () => {
    const fetchMock = vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('https://gitlab.archlinux.org/')) {
        throw new TypeError('Failed to fetch');
      }

      const target = decodeURIComponent(url.split('url=')[1] || '');
      if (target.includes('/languages')) {
        return json({ C: 90, Shell: 10 });
      }
      if (target.includes('/issues?state=opened')) {
        return json({}, { 'X-Total': '7' });
      }
      if (target.includes('/issues?state=closed')) {
        return json({}, { 'X-Total': '2' });
      }
      if (target.includes('/merge_requests')) {
        return json({}, { 'X-Total': '0' });
      }
      return json(gitlabProject);
    });

    const data = await new GitLabDriver().fetchRepo(
      'archlinux',
      'linux',
      '',
      'gitlab.archlinux.org'
    );

    expect(data.owner).toBe('archlinux');
    expect(data.repo).toBe('linux');
    expect(data.openIssues).toBe(7);
    expect(String(fetchMock.mock.calls[1][0])).toContain('/api/proxy?url=');
  });

  it('surfaces the CLI fallback when GitLab direct and proxy requests both fail', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(
      new GitLabDriver().fetchRepo('archlinux', 'linux', '', 'gitlab.archlinux.org')
    ).rejects.toMatchObject({
      platform: 'gitlab',
      status: 0,
      isCorsBlocked: true,
      message: expect.stringContaining('npx @m5dev/gitinfo'),
    });
    expect(CORS_PROXY_FALLBACK_MESSAGE).toContain('npx @m5dev/gitinfo');
  });

  it('loads GoogleSource Gitiles metadata through the proxy when direct requests are blocked', async () => {
    const fetchMock = vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://chromium.googlesource.com/')) {
        throw new TypeError('Failed to fetch');
      }

      const target = decodeURIComponent(url.split('url=')[1] || '');
      if (target.includes('+refs/heads/?format=JSON')) {
        return new Response(`)]}'\n{"main":{"value":"abc"}}`, {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (target.includes('/+/refs/heads/main?format=JSON')) {
        return new Response(
          `)]}'\n{"commit":"abc","author":{"name":"A","time":"Wed Mar 26 20:38:51 2025 -0700"},"message":"Latest change"}`,
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (target.includes('+archive/refs/heads/main.tar.gz') && init?.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { 'Content-Length': '8192' },
        });
      }
      if (target.endsWith('/?format=JSON')) {
        return new Response(
          `)]}'\n{"name":"chromium/src","description":"Chromium browser source"}`,
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      throw new Error(`Unexpected URL: ${target}`);
    });

    const data = await new GerritDriver().fetchRepo(
      'chromium',
      'src',
      undefined,
      'chromium.googlesource.com',
      undefined,
      'chromium/src'
    );

    expect(data).toMatchObject({
      platform: 'gerrit',
      host: 'chromium.googlesource.com',
      owner: 'chromium',
      repo: 'src',
      description: 'Chromium browser source',
      defaultBranch: 'main',
      sizeRawKb: 8,
      sizeSource: 'archive',
    });
    expect(String(fetchMock.mock.calls[1][0])).toContain('/api/proxy?url=');
  });

  it('surfaces the CLI fallback when Gerrit direct and proxy requests both fail', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(
      new GerritDriver().fetchRepo(
        'chromium',
        'src',
        undefined,
        'chromium.googlesource.com',
        undefined,
        'chromium/src'
      )
    ).rejects.toMatchObject({
      platform: 'gerrit',
      status: 0,
      isCorsBlocked: true,
      message: CORS_PROXY_FALLBACK_MESSAGE,
    });
  });

  it('loads Codeberg/Gitea metadata through the proxy when the direct request is blocked', async () => {
    const fetchMock = vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('https://projects.blender.org/')) {
        throw new TypeError('Failed to fetch');
      }

      const target = decodeURIComponent(url.split('url=')[1] || '');
      if (target.includes('/languages')) {
        return json({ C: 90, 'C++': 10 });
      }
      return json(codebergRepo);
    });

    const data = await new CodebergDriver().fetchRepo(
      'blender',
      'blender',
      '',
      'projects.blender.org'
    );

    expect(data.host).toBe('projects.blender.org');
    expect(data.repo).toBe('blender');
    expect(String(fetchMock.mock.calls[1][0])).toContain('/api/proxy?url=');
  });
});
