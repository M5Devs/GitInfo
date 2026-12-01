import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  parseRepoInput,
  parseGitHubRepo,
  resolveRepoInput,
  clearDetectedHostPlatformCache,
} from '../src/utils/parser';

describe('Multi-platform URL parser', () => {
  it('detects GitHub URLs and plain owner/repo input', () => {
    expect(parseRepoInput('github.com/facebook/react')).toMatchObject({
      platform: 'github',
      owner: 'facebook',
      repo: 'react',
      target: 'facebook/react',
    });

    expect(parseRepoInput('https://github.com/vitejs/vite/tree/main')).toMatchObject({
      platform: 'github',
      owner: 'vitejs',
      repo: 'vite',
      target: 'vitejs/vite',
    });

    expect(parseRepoInput('owner/repo')).toMatchObject({
      platform: 'github',
      owner: 'owner',
      repo: 'repo',
    });
  });

  it('detects GitLab URLs, nested groups, and subpaths', () => {
    expect(parseRepoInput('https://gitlab.com/gitlab-org/gitlab')).toMatchObject({
      platform: 'gitlab',
      owner: 'gitlab-org',
      repo: 'gitlab',
      target: 'gitlab-org/gitlab',
    });

    expect(parseRepoInput('gitlab.com/group/subgroup/project/-/tree/main')).toMatchObject({
      platform: 'gitlab',
      owner: 'group/subgroup',
      repo: 'project',
      target: 'group/subgroup/project',
    });

    expect(parseRepoInput('git@gitlab.com:group/project.git')).toMatchObject({
      platform: 'gitlab',
      owner: 'group',
      repo: 'project',
    });
  });

  it('detects Codeberg URLs and ignores extra path segments', () => {
    expect(parseRepoInput('https://codeberg.org/forgejo/forgejo')).toMatchObject({
      platform: 'codeberg',
      owner: 'forgejo',
      repo: 'forgejo',
      target: 'forgejo/forgejo',
    });

    expect(parseRepoInput('codeberg.org/owner/repo/src/branch/main')).toMatchObject({
      platform: 'codeberg',
      owner: 'owner',
      repo: 'repo',
    });

    expect(parseRepoInput('https://codeberg.org/owner/repo.git?tab=readme')).toMatchObject({
      platform: 'codeberg',
      owner: 'owner',
      repo: 'repo',
    });
  });

  it('builds canonical URLs per platform', () => {
    expect(parseRepoInput('gitlab.com/group/project')?.canonicalUrl).toBe(
      'https://gitlab.com/group/project'
    );
    expect(parseRepoInput('codeberg.org/owner/repo')?.canonicalUrl).toBe(
      'https://codeberg.org/owner/repo'
    );
    expect(parseRepoInput('facebook/react')?.canonicalUrl).toBe(
      'https://github.com/facebook/react'
    );
  });

  it('resolves platform prefixes and Gitea URLs', () => {
    expect(parseRepoInput('gl:gitlab-org/gitlab')).toMatchObject({
      platform: 'gitlab',
      owner: 'gitlab-org',
      repo: 'gitlab',
      target: 'gitlab-org/gitlab',
      canonicalUrl: 'https://gitlab.com/gitlab-org/gitlab',
    });

    expect(parseRepoInput('cb:forgejo/forgejo')).toMatchObject({
      platform: 'codeberg',
      owner: 'forgejo',
      repo: 'forgejo',
      target: 'forgejo/forgejo',
      canonicalUrl: 'https://codeberg.org/forgejo/forgejo',
    });

    expect(parseRepoInput('gh:torvalds/linux')).toMatchObject({
      platform: 'github',
      owner: 'torvalds',
      repo: 'linux',
      target: 'torvalds/linux',
      canonicalUrl: 'https://github.com/torvalds/linux',
    });

    expect(parseRepoInput('gt:gitea/tea')).toMatchObject({
      platform: 'gitea',
      owner: 'gitea',
      repo: 'tea',
      target: 'gitea/tea',
      canonicalUrl: 'https://gitea.com/gitea/tea',
    });

    expect(parseRepoInput('https://gitea.com/gitea/tea')).toMatchObject({
      platform: 'gitea',
      target: 'gitea/tea',
    });

    expect(parseRepoInput('gl:group/subgroup/project')).toMatchObject({
      platform: 'gitlab',
      owner: 'group/subgroup',
      repo: 'project',
      target: 'group/subgroup/project',
    });
  });

  it('detects self-hosted GitLab and Gitea hosts', () => {
    expect(parseRepoInput('https://projects.blender.org/blender/blender')).toMatchObject({
      platform: 'gitea',
      host: 'projects.blender.org',
      customHost: 'projects.blender.org',
      owner: 'blender',
      repo: 'blender',
      target: 'blender/blender',
    });

    expect(
      parseRepoInput('https://gitlab.archlinux.org/archlinux/packaging/packages/linux')
    ).toMatchObject({
      platform: 'gitlab',
      host: 'gitlab.archlinux.org',
      customHost: 'gitlab.archlinux.org',
      owner: 'archlinux/packaging/packages',
      repo: 'linux',
      target: 'archlinux/packaging/packages/linux',
    });

    expect(parseRepoInput('https://gitlab.alpinelinux.org/alpine/aports')).toMatchObject({
      platform: 'gitlab',
      host: 'gitlab.alpinelinux.org',
      customHost: 'gitlab.alpinelinux.org',
      owner: 'alpine',
      repo: 'aports',
      target: 'alpine/aports',
    });

    expect(parseRepoInput('https://gitlab.gnome.org/GNOME/gtk')).toMatchObject({
      platform: 'gitlab',
      host: 'gitlab.gnome.org',
      target: 'GNOME/gtk',
    });

    expect(parseRepoInput('https://salsa.debian.org/debian/apt')).toMatchObject({
      platform: 'gitlab',
      host: 'salsa.debian.org',
      target: 'debian/apt',
    });

    expect(parseRepoInput('https://invent.kde.org/kde/krita')).toMatchObject({
      platform: 'gitlab',
      host: 'invent.kde.org',
      target: 'kde/krita',
    });
  });

  it('applies explicit platform prefixes on custom hosts', () => {
    expect(
      parseRepoInput('gl:https://gitlab.archlinux.org/archlinux/packaging/packages/linux')
    ).toMatchObject({
      platform: 'gitlab',
      host: 'gitlab.archlinux.org',
      target: 'archlinux/packaging/packages/linux',
    });

    expect(parseRepoInput('gt:https://projects.blender.org/blender/blender')).toMatchObject({
      platform: 'gitea',
      host: 'projects.blender.org',
      target: 'blender/blender',
    });
  });

  it('rejects unsupported hosts and malformed paths', () => {
    expect(parseRepoInput('https://otherdomain.com/owner/repo')).toBeNull();
    expect(parseRepoInput('gitlab.com/group')).toBeNull();
    expect(parseRepoInput('codeberg.org/owner')).toBeNull();
    expect(parseRepoInput('$$invalid$$/repo')).toBeNull();
    expect(parseRepoInput('')).toBeNull();
  });

  it('keeps the legacy parseGitHubRepo helper limited to GitHub', () => {
    expect(parseGitHubRepo('facebook/react')).toEqual({ owner: 'facebook', repo: 'react' });
    expect(parseGitHubRepo('https://gitlab.com/group/project')).toBeNull();
    expect(parseGitHubRepo('https://codeberg.org/owner/repo')).toBeNull();
  });
});

describe('Custom host probing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    clearDetectedHostPlatformCache();
  });

  it('probes and caches a custom GitLab instance', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => ({
      ok: String(url).includes('/api/v4/version'),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const first = await resolveRepoInput('https://git.example.com/group/project');
    expect(first).toMatchObject({
      platform: 'gitlab',
      host: 'git.example.com',
      customHost: 'git.example.com',
      target: 'group/project',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const second = await resolveRepoInput('https://git.example.com/group/other');
    expect(second).toMatchObject({ platform: 'gitlab', target: 'group/other' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('probes and detects a custom Gitea instance', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => ({
      ok: String(url).includes('/api/v1/version'),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const parsed = await resolveRepoInput('https://forge.example.com/owner/repo');
    expect(parsed).toMatchObject({
      platform: 'gitea',
      host: 'forge.example.com',
      target: 'owner/repo',
    });
  });
});
