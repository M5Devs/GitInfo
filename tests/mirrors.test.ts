import { describe, expect, it } from 'vitest';
import { findRepositoryMirror } from '../src/utils/mirrors';

describe('findRepositoryMirror', () => {
  it('resolves GoogleSource Chromium to its GitHub mirror', () => {
    expect(
      findRepositoryMirror('gerrit', 'chromium.googlesource.com', 'chromium/src')
    ).toMatchObject({
      platform: 'github',
      host: 'github.com',
      target: 'chromium/chromium',
      canonicalUrl: 'https://github.com/chromium/chromium',
      label: 'GitHub',
    });
  });

  it('resolves GitHub Chromium back to GoogleSource', () => {
    expect(
      findRepositoryMirror('github', 'github.com', 'chromium/chromium')
    ).toMatchObject({
      platform: 'gerrit',
      host: 'chromium.googlesource.com',
      target: 'chromium/src',
      canonicalUrl: 'https://chromium.googlesource.com/chromium/src',
      label: 'GoogleSource',
    });
  });

  it('resolves Blender Gitea to GitHub and back', () => {
    expect(
      findRepositoryMirror('gitea', 'projects.blender.org', 'blender/blender')
    ).toMatchObject({
      platform: 'github',
      target: 'blender/blender',
      canonicalUrl: 'https://github.com/blender/blender',
    });

    expect(
      findRepositoryMirror('github', 'github.com', 'blender/blender')
    ).toMatchObject({
      platform: 'gitea',
      host: 'projects.blender.org',
      target: 'blender/blender',
      canonicalUrl: 'https://projects.blender.org/blender/blender',
      label: 'Gitea',
    });
  });

  it('resolves the curated Gitea mirror to go-gitea/gitea', () => {
    expect(
      findRepositoryMirror('gitea', 'gitea.com', 'gitea/gitea-mirror')
    ).toMatchObject({
      platform: 'github',
      target: 'go-gitea/gitea',
      canonicalUrl: 'https://github.com/go-gitea/gitea',
    });
  });

  it('maps the GNOME GitLab group to GitHub bidirectionally', () => {
    expect(
      findRepositoryMirror('gitlab', 'gitlab.gnome.org', 'GNOME/gimp')
    ).toMatchObject({
      platform: 'github',
      target: 'GNOME/gimp',
      canonicalUrl: 'https://github.com/GNOME/gimp',
    });

    expect(
      findRepositoryMirror('github', 'github.com', 'GNOME/gimp')
    ).toMatchObject({
      platform: 'gitlab',
      host: 'gitlab.gnome.org',
      target: 'GNOME/gimp',
      canonicalUrl: 'https://gitlab.gnome.org/GNOME/gimp',
    });
  });

  it('parses a "Mirror of" description', () => {
    expect(
      findRepositoryMirror(
        'gitea',
        'gitea.com',
        'someone/project',
        'Mirror of https://github.com/upstream/project.'
      )
    ).toMatchObject({
      platform: 'github',
      target: 'upstream/project',
      canonicalUrl: 'https://github.com/upstream/project',
    });
  });

  it('parses an API mirror_url payload', () => {
    expect(
      findRepositoryMirror(
        'gitlab',
        'gitlab.com',
        'someone/project',
        undefined,
        'https://codeberg.org/upstream/project.git'
      )
    ).toMatchObject({
      platform: 'codeberg',
      host: 'codeberg.org',
      target: 'upstream/project',
      canonicalUrl: 'https://codeberg.org/upstream/project',
    });
  });

  it('returns null when no counterpart is known', () => {
    expect(findRepositoryMirror('github', 'github.com', 'facebook/react')).toBeNull();
    expect(findRepositoryMirror('gitlab', 'gitlab.com', 'gitlab-org/gitlab')).toBeNull();
    expect(
      findRepositoryMirror(
        'gitea',
        'gitea.com',
        'someone/project',
        'Mirror of https://gitea.com/someone/project'
      )
    ).toBeNull();
  });
});
