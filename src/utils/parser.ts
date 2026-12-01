import type { Platform } from '../api/types';

export interface ParsedRepo {
  platform: Platform;
  owner: string;
  repo: string;
  target: string;
  canonicalUrl: string;
}

export interface GitHubParsedRepo {
  owner: string;
  repo: string;
}

const HOST_PLATFORMS: Record<string, Platform> = {
  'github.com': 'github',
  'gitlab.com': 'gitlab',
  'codeberg.org': 'codeberg',
  'gitea.com': 'gitea',
};

const PREFIX_PLATFORMS: Record<string, Platform> = {
  gh: 'github',
  github: 'github',
  gl: 'gitlab',
  gitlab: 'gitlab',
  cb: 'codeberg',
  codeberg: 'codeberg',
  gt: 'gitea',
  gitea: 'gitea',
};

const PLATFORM_BASE_URLS: Record<Platform, string> = {
  github: 'https://github.com',
  gitlab: 'https://gitlab.com',
  codeberg: 'https://codeberg.org',
  gitea: 'https://gitea.com',
};

const GITHUB_OWNER_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const GENERIC_SEGMENT_RE = /^[a-zA-Z0-9_.-]+$/;

function buildParsed(platform: Platform, owner: string, repo: string): ParsedRepo {
  return {
    platform,
    owner,
    repo,
    target: `${owner}/${repo}`,
    canonicalUrl: `${PLATFORM_BASE_URLS[platform]}/${owner}/${repo}`,
  };
}

export function parseRepoInput(input: string): ParsedRepo | null {
  if (!input || typeof input !== 'string') {
    return null;
  }

  let cleaned = input.trim();
  if (!cleaned) {
    return null;
  }

  let forcedPlatform: Platform | null = null;
  const prefixMatch = cleaned.match(/^(github|gitlab|codeberg|gitea|gh|gl|cb|gt):(.+)$/i);
  if (prefixMatch) {
    forcedPlatform = PREFIX_PLATFORMS[prefixMatch[1].toLowerCase()];
    cleaned = prefixMatch[2].trim();
    if (!cleaned) {
      return null;
    }
  }

  // Support scp-like and ssh URLs in addition to browser URLs.
  cleaned = cleaned.replace(/^git@([^:]+):(.+)$/i, '$1/$2');
  cleaned = cleaned.replace(/^ssh:\/\/git@/i, '');
  cleaned = cleaned.replace(/^https?:\/\//i, '');
  cleaned = cleaned.replace(/^www\./i, '');
  cleaned = cleaned.split('?')[0].split('#')[0];
  cleaned = cleaned.replace(/\/+$/g, '');

  if (cleaned.endsWith('.git')) {
    cleaned = cleaned.slice(0, -4);
  }

  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) {
    return null;
  }

  const host = parts[0].toLowerCase();
  const hostPlatform = HOST_PLATFORMS[host];
  let platform: Platform;
  let pathParts: string[];

  if (hostPlatform) {
    platform = forcedPlatform ?? hostPlatform;
    pathParts = parts.slice(1);
  } else if (host.includes('.')) {
    // Looks like an unsupported host rather than a plain owner/repo pair.
    return null;
  } else {
    platform = forcedPlatform ?? 'github';
    pathParts = parts;
  }

  if (platform === 'gitlab') {
    const separatorIndex = pathParts.indexOf('-');
    if (separatorIndex >= 0) {
      pathParts = pathParts.slice(0, separatorIndex);
    }

    if (pathParts.length < 2) {
      return null;
    }

    const repo = pathParts[pathParts.length - 1];
    const ownerParts = pathParts.slice(0, -1);

    if (!ownerParts.every((part) => GENERIC_SEGMENT_RE.test(part)) || !GENERIC_SEGMENT_RE.test(repo)) {
      return null;
    }

    return buildParsed(platform, ownerParts.join('/'), repo);
  }

  const owner = pathParts[0];
  const repo = pathParts[1];

  if (!owner || !repo) {
    return null;
  }

  if (platform === 'github') {
    if (!GITHUB_OWNER_RE.test(owner) || !GENERIC_SEGMENT_RE.test(repo)) {
      return null;
    }
  } else if (!GENERIC_SEGMENT_RE.test(owner) || !GENERIC_SEGMENT_RE.test(repo)) {
    return null;
  }

  return buildParsed(platform, owner, repo);
}

/** @deprecated Use parseRepoInput for multi-platform detection. */
export function parseGitHubRepo(input: string): GitHubParsedRepo | null {
  const parsed = parseRepoInput(input);
  if (!parsed || parsed.platform !== 'github') {
    return null;
  }

  return { owner: parsed.owner, repo: parsed.repo };
}
