import { afterEach, describe, expect, it, vi } from 'vitest';
import { GerritDriver, parseGerritJson } from '../src/api/gerrit';
import { getPlatformBadge } from '../src/utils/repoVisibility';
import { parseRepoInput } from '../src/utils/parser';

describe('parseGerritJson', () => {
  it('strips the anti-XSSI prefix and parses nested objects', () => {
    const raw = `)]}'
{
  "project": "mediawiki/core",
  "branches": [{ "ref": "refs/heads/master", "revision": "abc123" }],
  "meta": { "ok": true, "count": 2 }
}`;

    expect(parseGerritJson(raw)).toEqual({
      project: 'mediawiki/core',
      branches: [{ ref: 'refs/heads/master', revision: 'abc123' }],
      meta: { ok: true, count: 2 },
    });
  });

  it('parses plain JSON without a prefix', () => {
    expect(parseGerritJson('{"ok":true}')).toEqual({ ok: true });
  });
});

describe('Gerrit URL parsing', () => {
  it('detects GoogleSource Gitiles projects', () => {
    expect(
      parseRepoInput('https://android.googlesource.com/platform/frameworks/base')
    ).toMatchObject({
      platform: 'gerrit',
      host: 'android.googlesource.com',
      customHost: 'android.googlesource.com',
      target: 'platform/frameworks/base',
      project: 'platform/frameworks/base',
      owner: 'platform/frameworks',
      repo: 'base',
      canonicalUrl: 'https://android.googlesource.com/platform/frameworks/base',
    });

    expect(parseRepoInput('https://chromium.googlesource.com/chromium/src')).toMatchObject({
      platform: 'gerrit',
      host: 'chromium.googlesource.com',
      target: 'chromium/src',
    });
  });

  it('detects major Gerrit networks and strips their base paths', () => {
    expect(parseRepoInput('https://gerrit.wikimedia.org/r/mediawiki/core')).toMatchObject({
      platform: 'gerrit',
      host: 'gerrit.wikimedia.org',
      basePath: 'r',
      target: 'mediawiki/core',
      project: 'mediawiki/core',
      owner: 'mediawiki',
      repo: 'core',
      canonicalUrl: 'https://gerrit.wikimedia.org/r/mediawiki/core',
    });

    expect(parseRepoInput('https://codereview.qt-project.org/qt/qtbase')).toMatchObject({
      platform: 'gerrit',
      host: 'codereview.qt-project.org',
      target: 'qt/qtbase',
    });

    expect(
      parseRepoInput('https://review.lineageos.org/LineageOS/android_frameworks_base')
    ).toMatchObject({
      platform: 'gerrit',
      host: 'review.lineageos.org',
      target: 'LineageOS/android_frameworks_base',
    });

    expect(
      parseRepoInput('https://review.tizen.org/gerrit/platform/core/appfw')
    ).toMatchObject({
      platform: 'gerrit',
      host: 'review.tizen.org',
      basePath: 'gerrit',
      target: 'platform/core/appfw',
      canonicalUrl: 'https://review.tizen.org/gerrit/platform/core/appfw',
    });

    expect(
      parseRepoInput('https://git.eclipse.org/r/platform/eclipse.platform.ui')
    ).toMatchObject({
      platform: 'gerrit',
      host: 'git.eclipse.org',
      basePath: 'r',
      target: 'platform/eclipse.platform.ui',
    });

    expect(parseRepoInput('https://gerrit.libreoffice.org/core')).toMatchObject({
      platform: 'gerrit',
      host: 'gerrit.libreoffice.org',
      target: 'core',
      repo: 'core',
    });

    expect(parseRepoInput('https://review.opendev.org/openstack/nova')).toMatchObject({
      platform: 'gerrit',
      host: 'review.opendev.org',
      target: 'openstack/nova',
    });
  });

  it('supports gs, googlesource, and gerrit prefixes', () => {
    expect(
      parseRepoInput('gs:android.googlesource.com/platform/frameworks/base')
    ).toMatchObject({
      platform: 'gerrit',
      host: 'android.googlesource.com',
      target: 'platform/frameworks/base',
    });

    expect(
      parseRepoInput('googlesource:chromium.googlesource.com/chromium/src')
    ).toMatchObject({
      platform: 'gerrit',
      host: 'chromium.googlesource.com',
      target: 'chromium/src',
    });

    expect(
      parseRepoInput('gerrit:https://gerrit.example.com/gerrit/team/project')
    ).toMatchObject({
      platform: 'gerrit',
      host: 'gerrit.example.com',
      basePath: 'gerrit',
      target: 'team/project',
      customHost: 'gerrit.example.com',
    });
  });
});

describe('Gerrit platform badges', () => {
  it('brands known Gerrit networks and GoogleSource', () => {
    expect(getPlatformBadge('gerrit', 'android.googlesource.com').label).toBe(
      '🤖 GoogleSource'
    );
    expect(getPlatformBadge('gerrit', 'gerrit.wikimedia.org/r').label).toBe(
      '📖 Gerrit (Wikimedia)'
    );
    expect(getPlatformBadge('gerrit', 'codereview.qt-project.org').label).toBe(
      '🎨 Gerrit (Qt Project)'
    );
    expect(getPlatformBadge('gerrit', 'review.lineageos.org').label).toBe(
      '👾 Gerrit (LineageOS)'
    );
    expect(getPlatformBadge('gerrit', 'review.tizen.org').label).toBe(
      '📱 Gerrit (Tizen)'
    );
    expect(getPlatformBadge('gerrit', 'gerrit.libreoffice.org').label).toBe(
      '📄 Gerrit (LibreOffice)'
    );
    expect(getPlatformBadge('gerrit', 'gerrit.example.com').label).toBe(
      '⚙️ Gerrit Code Review'
    );
  });
});

describe('GerritDriver', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads Gitiles project metadata, branches, commit, and archive size', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);

      if (target.includes('+refs/heads/?format=JSON')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () => `)]}'\n{"main":{"value":"abc"},"master":{"value":"def"}}`,
        };
      }

      if (target.includes('/+/refs/heads/main?format=JSON')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () =>
            `)]}'\n{"commit":"abc","author":{"name":"A","time":"Wed Mar 26 20:38:51 2025 -0700"},"message":"Latest change"}`,
        };
      }

      if (target.includes('+log/refs/heads/main?format=JSON&n=100')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () =>
            `)]}'\n{"log":[{"commit":"root","author":{"name":"Root","time":"Sat Jan 01 00:00:00 2011 +0000"}}]}`,
        };
      }

      if (target.endsWith('/?format=JSON')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () =>
            `)]}'\n{"name":"platform/frameworks/base","clone_url":"https://android.googlesource.com/platform/frameworks/base","description":"Android framework classes and services"}`,
        };
      }

      if (target.includes('+archive/refs/heads/main.tar.gz') && init?.method === 'HEAD') {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-length': '2048' }),
        };
      }

      throw new Error(`Unexpected URL: ${target}`);
    });

    vi.stubGlobal('fetch', fetchMock);

    const repo = await new GerritDriver().fetchRepo(
      'platform/frameworks',
      'base',
      undefined,
      'android.googlesource.com',
      undefined,
      'platform/frameworks/base'
    );

    expect(repo).toMatchObject({
      platform: 'gerrit',
      owner: 'platform/frameworks',
      repo: 'base',
      name: 'platform/frameworks/base',
      description: 'Android framework classes and services',
      latestCommit: 'abc',
      firstCommitDate: '2011-01-01T00:00:00.000Z',
      firstCommitUrl: 'https://android.googlesource.com/platform/frameworks/base/+/root',
      projectAgeFormatted: expect.stringContaining('Born: Jan 2011'),
      sizeRawKb: 2,
      zipSnapshotSizeKb: 2,
      sizeSource: 'archive',
      defaultBranch: 'main',
      lastPushed: '2025-03-27T03:38:51.000Z',
      zipDownloadUrl:
        'https://android.googlesource.com/platform/frameworks/base/+archive/refs/heads/main.tar.gz',
      shallowCloneUrl: 'https://android.googlesource.com/platform/frameworks/base',
      htmlUrl: 'https://android.googlesource.com/platform/frameworks/base',
      stars: 0,
      forks: 0,
      languages: {},
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://android.googlesource.com/platform/frameworks/base/?format=JSON',
      expect.any(Object)
    );
  });

  it('loads Gerrit REST metadata and uses Gitiles web links for archives', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);

      if (target.endsWith('/projects/mediawiki%2Fcore')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () =>
            `)]}'\n{"id":"mediawiki%2Fcore","name":"mediawiki/core","description":"MediaWiki core","web_links":[{"name":"gitiles","url":"https://gerrit.wikimedia.org/g/mediawiki/core"}]}`,
        };
      }

      if (target.endsWith('/projects/mediawiki%2Fcore/branches')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () =>
            `)]}'\n[{"ref":"HEAD","revision":"master"},{"ref":"refs/heads/master","revision":"abc"}]`,
        };
      }

      if (target.includes('/changes/?q=')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () =>
            `)]}'\n[{"subject":"Latest merged change","submitted":"2026-12-17 07:35:21.000000000"}]`,
        };
      }

      if (target.includes('+log/refs/heads/master?format=JSON&n=100')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: async () =>
            `)]}'\n{"log":[{"commit":"root","author":{"name":"Root","time":"Sun Jan 15 00:00:00 2006 +0000"}}]}`,
        };
      }

      if (target.includes('+archive/refs/heads/master.tar.gz') && init?.method === 'HEAD') {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-length': '4096' }),
        };
      }

      throw new Error(`Unexpected URL: ${target}`);
    });

    vi.stubGlobal('fetch', fetchMock);

    const repo = await new GerritDriver().fetchRepo(
      'mediawiki',
      'core',
      undefined,
      'gerrit.wikimedia.org',
      'r',
      'mediawiki/core'
    );

    expect(repo).toMatchObject({
      platform: 'gerrit',
      host: 'gerrit.wikimedia.org/r',
      owner: 'mediawiki',
      repo: 'core',
      name: 'mediawiki/core',
      description: 'MediaWiki core',
      latestCommit: 'abc',
      firstCommitDate: '2006-01-15T00:00:00.000Z',
      firstCommitUrl: 'https://gerrit.wikimedia.org/g/mediawiki/core/+/root',
      projectAgeFormatted: expect.stringContaining('Born: Jan 2006'),
      sizeRawKb: 4,
      defaultBranch: 'master',
      lastPushed: '2026-12-17T07:35:21.000Z',
      zipDownloadUrl:
        'https://gerrit.wikimedia.org/g/mediawiki/core/+archive/refs/heads/master.tar.gz',
      htmlUrl: 'https://gerrit.wikimedia.org/g/mediawiki/core',
      shallowCloneUrl: 'https://gerrit.wikimedia.org/r/mediawiki/core',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://gerrit.wikimedia.org/r/projects/mediawiki%2Fcore',
      expect.any(Object)
    );
  });
});
