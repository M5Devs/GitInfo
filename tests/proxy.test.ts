import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PROXY_USER_AGENT,
  onRequest,
  onRequestOptions,
  validateProxyTarget,
} from '../functions/api/proxy';

function contextFor(targetUrl: string, method = 'GET', headers?: HeadersInit) {
  return {
    request: new Request(
      `https://gitinfo.test/api/proxy?url=${encodeURIComponent(targetUrl)}`,
      { method, headers }
    ),
  };
}

describe('SSRF-guarded proxy validation', () => {
  it('allows valid https Git API URLs', () => {
    expect(
      validateProxyTarget('https://projects.blender.org/api/v1/repos/blender/blender').status
    ).toBe(200);
    expect(validateProxyTarget('https://gitlab.archlinux.org/api/v4/projects/archlinux').status).toBe(
      200
    );
    expect(validateProxyTarget('https://example.com:8443/api/v1/repos/a/b').status).toBe(200);
  });

  it('allows GoogleSource Gitiles metadata, refs, commits, and archives', () => {
    [
      'https://chromium.googlesource.com/chromium/src/?format=JSON',
      'https://chromium.googlesource.com/chromium/src/+refs/heads/?format=JSON',
      'https://chromium.googlesource.com/chromium/src/+/refs/heads/main?format=JSON',
      'https://chromium.googlesource.com/chromium/src/+archive/refs/heads/main.tar.gz',
      'https://android.googlesource.com/platform/frameworks/base/?format=json',
      'https://android.googlesource.com/platform/frameworks/base/+refs/heads/',
    ].forEach((target) => expect(validateProxyTarget(target).status).toBe(200));
  });

  it('allows known Gerrit REST and Gitiles archive endpoints', () => {
    [
      'https://gerrit.wikimedia.org/r/projects/mediawiki%2Fcore',
      'https://gerrit.wikimedia.org/r/projects/mediawiki%2Fcore/branches',
      'https://gerrit.wikimedia.org/r/changes/?q=project%3Amediawiki%2Fcore',
      'https://gerrit.wikimedia.org/g/mediawiki/core/+archive/refs/heads/master.tar.gz',
      'https://review.opendev.org/projects/openstack%2Fnova',
      'https://review.tizen.org/gerrit/changes/?q=project%3Aplatform%2Fcore',
      'https://review.lineageos.org/projects/LineageOS%2Fandroid_frameworks_base',
      'https://codereview.qt-project.org/changes/?q=project%3Aqt%2Fqtbase',
      'https://git.eclipse.org/r/projects/platform%2Feclipse.platform.ui',
    ].forEach((target) => expect(validateProxyTarget(target).status).toBe(200));
  });

  it('rejects unsupported GoogleSource/Gerrit hosts and paths', () => {
    [
      'https://chromium.googlesource.com/',
      'https://chromium.googlesource.com/chromium/src',
      'https://chromium.googlesource.com.evil.example/chromium/src/?format=JSON',
      'https://notgooglesource.com/chromium/src/?format=JSON',
      'https://evil.example/chromium/src/?format=JSON',
      'https://gerrit.example.com/projects/a',
      'https://gerrit.wikimedia.org/r/',
      'https://gerrit.wikimedia.org/r/accounts/self',
      'https://127.0.0.1/chromium/src/?format=JSON',
    ].forEach((target) => expect(validateProxyTarget(target).status).toBe(403));
  });

  it('rejects non-https and credential-bearing URLs', () => {
    expect(validateProxyTarget('http://example.com/api/v1/repos/a/b').status).toBe(400);
    expect(validateProxyTarget('https://user:pass@example.com/api/v1/repos/a/b').status).toBe(400);
    expect(validateProxyTarget(null).status).toBe(400);
  });

  it.each([
    'https://127.0.0.1/api/v1/repos/a/b',
    'https://localhost/api/v1/repos/a/b',
    'https://10.0.0.8/api/v4/projects/a',
    'https://172.16.0.8/api/v4/projects/a',
    'https://172.31.255.8/api/v4/projects/a',
    'https://192.168.1.8/api/v4/projects/a',
    'https://169.254.169.254/api/v1/repos/a/b',
    'https://[::1]/api/v4/projects/a',
    'https://[fc00::1]/api/v4/projects/a',
    'https://2130706433/api/v1/repos/a/b',
    'https://127.1/api/v1/repos/a/b',
    'https://gitea.local/api/v1/repos/a/b',
    'https://metadata.google.internal/api/v1/repos/a/b',
    'https://127.0.0.1.nip.io/api/v1/repos/a/b',
  ])('rejects private/internal target %s', (target) => {
    expect(validateProxyTarget(target).status).toBe(403);
  });

  it('rejects non-Git-API paths', () => {
    expect(validateProxyTarget('https://example.com/').status).toBe(403);
    expect(validateProxyTarget('https://example.com/api/v3/projects/a').status).toBe(403);
    expect(validateProxyTarget('https://example.com/api/v4').status).toBe(403);
    expect(validateProxyTarget('https://example.com/health').status).toBe(403);
  });
});

describe('proxy endpoint', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('responds to CORS preflight', async () => {
    const response = await onRequestOptions();
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-allow-methods')).toContain('GET');
  });

  it('fetches a valid API URL with the GitInfo user agent and cache headers', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ full_name: 'blender/blender' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const target = 'https://projects.blender.org/api/v1/repos/blender/blender';
    const response = await onRequest(contextFor(target));

    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toContain('max-age=60');
    expect(await response.json()).toEqual({ full_name: 'blender/blender' });

    const [calledUrl, init] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe(target);
    expect(init.redirect).toBe('manual');
    expect(init.headers['User-Agent']).toBe(PROXY_USER_AGENT);
  });

  it('forwards authorization headers without cookies', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const target = 'https://gitlab.archlinux.org/api/v4/projects/archlinux';
    await onRequest(
      contextFor(target, 'GET', {
        Authorization: 'Bearer token',
        'PRIVATE-TOKEN': 'glpat-test',
        Cookie: 'session=secret',
      })
    );

    const init = fetchMock.mock.calls[0][1];
    expect(init.headers.Authorization).toBe('Bearer token');
    expect(init.headers['PRIVATE-TOKEN']).toBe('glpat-test');
    expect(init.headers.Cookie).toBeUndefined();
  });

  it('proxies GoogleSource Gitiles JSON with CORS headers', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ name: 'chromium/src' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const target = 'https://chromium.googlesource.com/chromium/src/?format=JSON';
    const response = await onRequest(contextFor(target));

    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(await response.json()).toEqual({ name: 'chromium/src' });
    expect(fetchMock.mock.calls[0][0]).toBe(target);
  });

  it('forwards Content-Length for HEAD archive probes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(null, {
          status: 200,
          headers: { 'Content-Length': '4096', 'Content-Type': 'application/gzip' },
        })
      )
    );

    const target =
      'https://chromium.googlesource.com/chromium/src/+archive/refs/heads/main.tar.gz';
    const response = await onRequest(contextFor(target, 'HEAD'));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-length')).toBe('4096');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('forwards pagination headers used for commit counts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('[]', {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'X-Total': '123',
            'X-Total-Count': '456',
            Link: '<https://example.com/commits?page=123>; rel="last"',
          },
        })
      )
    );

    const target =
      'https://gitlab.archlinux.org/api/v4/projects/archlinux/repository/commits?per_page=1';
    const response = await onRequest(contextFor(target));

    expect(response.headers.get('x-total')).toBe('123');
    expect(response.headers.get('x-total-count')).toBe('456');
    expect(response.headers.get('link')).toContain('rel="last"');
    expect(response.headers.get('access-control-expose-headers')).toContain('X-Total-Count');
  });

  it('returns 403 for internal targets', async () => {
    const response = await onRequest(contextFor('https://127.0.0.1/api/v1/repos/a/b'));
    expect(response.status).toBe(403);
    expect(response.headers.get('x-gitinfo-proxy-error')).toBe('1');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('returns 400 for missing or non-https targets', async () => {
    const missing = await onRequest({
      request: new Request('https://gitinfo.test/api/proxy'),
    });
    expect(missing.status).toBe(400);

    const insecure = await onRequest(contextFor('http://example.com/api/v1/repos/a/b'));
    expect(insecure.status).toBe(400);
  });

  it('returns 405 for non-GET methods', async () => {
    const response = await onRequest(contextFor('https://example.com/api/v1/repos/a/b', 'POST'));
    expect(response.status).toBe(405);
  });

  it('does not follow upstream redirects', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(null, {
          status: 302,
          headers: { Location: 'https://127.0.0.1/api/v1/repos/a/b' },
        })
      )
    );

    const response = await onRequest(contextFor('https://example.com/api/v1/repos/a/b'));
    expect(response.status).toBe(502);
    expect(response.headers.get('x-gitinfo-proxy-error')).toBe('1');
  });

  it('returns 502 when upstream fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const response = await onRequest(contextFor('https://example.com/api/v1/repos/a/b'));
    expect(response.status).toBe(502);
    expect(response.headers.get('x-gitinfo-proxy-error')).toBe('1');
  });
});
