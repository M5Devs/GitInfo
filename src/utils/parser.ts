import type { Platform } from '../api/types';
import {
  getGerritBasePath,
  isGerritHost,
  stripGerritBasePath,
} from './gerritHosts';

export interface ParsedRepo {
  platform: Platform;
  owner: string;
  repo: string;
  target: string;
  project: string;
  canonicalUrl: string;
  host: string;
  basePath?: string;
  customHost?: string;
}

export interface GitHubParsedRepo {
  owner: string;
  repo: string;
}

interface UnknownHostParse {
  host: string;
  pathParts: string[];
}

interface ParseAttempt {
  parsed: ParsedRepo | null;
  unknownHost?: UnknownHostParse;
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
  gs: 'gerrit',
  googlesource: 'gerrit',
  gerrit: 'gerrit',
};

const PLATFORM_BASE_URLS: Record<Platform, string> = {
  github: 'https://github.com',
  gitlab: 'https://gitlab.com',
  codeberg: 'https://codeberg.org',
  gitea: 'https://gitea.com',
  gerrit: 'https://gerrit.wikimedia.org/r',
};

const KNOWN_GITLAB_HOSTS = new Set([
  'salsa.debian.org',
  'invent.kde.org',
  'code.videolan.org',
]);

const KNOWN_GITEA_HOSTS = new Set(['projects.blender.org']);

const GITHUB_OWNER_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const GENERIC_SEGMENT_RE = /^[a-zA-Z0-9_.-]+$/;

const PROBE_TIMEOUT_MS = 2500;
const detectedHostPlatforms = new Map<string, Platform>();

function getDefaultHost(platform: Platform): string {
  return new URL(PLATFORM_BASE_URLS[platform]).host;
}

function buildParsed(
  platform: Platform,
  owner: string,
  repo: string,
  host: string,
  options: { basePath?: string; project?: string } = {}
): ParsedRepo {
  const project = options.project ?? [owner, repo].filter(Boolean).join('/');
  const basePath = options.basePath || '';
  const baseUrl = `https://${host}${basePath ? `/${basePath}` : ''}`;
  const customHost = host === getDefaultHost(platform) ? undefined : host;
  return {
    platform,
    owner,
    repo,
    target: project,
    project,
    canonicalUrl: `${baseUrl}/${project}`,
    host,
    ...(basePath ? { basePath } : {}),
    ...(customHost ? { customHost } : {}),
  };
}

function detectPlatformByHost(host: string): Platform | null {
  if (isGerritHost(host)) {
    return 'gerrit';
  }
  if (KNOWN_GITLAB_HOSTS.has(host) || host.includes('gitlab.')) {
    return 'gitlab';
  }
  if (KNOWN_GITEA_HOSTS.has(host) || host.includes('gitea.') || host.includes('forgejo.')) {
    return 'gitea';
  }
  return null;
}

function parsePathParts(
  platform: Platform,
  pathParts: string[],
  host: string
): ParsedRepo | null {
  if (platform === 'gerrit') {
    const basePath = getGerritBasePath(host, pathParts);
    const projectParts = stripGerritBasePath(host, pathParts);

    if (
      projectParts.length === 0 ||
      !projectParts.every((part) => GENERIC_SEGMENT_RE.test(part))
    ) {
      return null;
    }

    const project = projectParts.join('/');
    return buildParsed(platform, projectParts.slice(0, -1).join('/'), projectParts.at(-1) || '', host, {
      basePath,
      project,
    });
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

    if (
      !ownerParts.every((part) => GENERIC_SEGMENT_RE.test(part)) ||
      !GENERIC_SEGMENT_RE.test(repo)
    ) {
      return null;
    }

    return buildParsed(platform, ownerParts.join('/'), repo, host);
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

  return buildParsed(platform, owner, repo, host);
}

function parseInput(input: string): ParseAttempt {
  if (!input || typeof input !== 'string') {
    return { parsed: null };
  }

  let cleaned = input.trim();
  if (!cleaned) {
    return { parsed: null };
  }

  let forcedPlatform: Platform | null = null;
  const prefixMatch = cleaned.match(
    /^(github|gitlab|codeberg|gitea|googlesource|gerrit|gh|gl|cb|gt|gs):(.+)$/i
  );
  if (prefixMatch) {
    forcedPlatform = PREFIX_PLATFORMS[prefixMatch[1].toLowerCase()];
    cleaned = prefixMatch[2].trim();
    if (!cleaned) {
      return { parsed: null };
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
    return { parsed: null };
  }

  const firstPart = parts[0].toLowerCase();
  const looksLikeHost =
    firstPart.includes('.') || firstPart.includes(':') || firstPart === 'localhost';

  if (looksLikeHost) {
    const host = firstPart;
    const pathParts = parts.slice(1);
    const knownPlatform = HOST_PLATFORMS[host];
    const heuristicPlatform = knownPlatform ?? detectPlatformByHost(host);

    if (heuristicPlatform) {
      return {
        parsed: parsePathParts(forcedPlatform ?? heuristicPlatform, pathParts, host),
      };
    }

    if (forcedPlatform) {
      return { parsed: parsePathParts(forcedPlatform, pathParts, host) };
    }

    return { parsed: null, unknownHost: { host, pathParts } };
  }

  const platform = forcedPlatform ?? 'github';
  return { parsed: parsePathParts(platform, parts, getDefaultHost(platform)) };
}

async function probeEndpoint(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export function clearDetectedHostPlatformCache(): void {
  detectedHostPlatforms.clear();
}

export async function detectCustomHostPlatform(host: string): Promise<Platform | null> {
  const normalizedHost = host.toLowerCase();
  const cached = detectedHostPlatforms.get(normalizedHost);
  if (cached) {
    return cached;
  }

  const baseUrl = `https://${normalizedHost}`;
  const [isGitea, isGitLab] = await Promise.all([
    probeEndpoint(`${baseUrl}/api/v1/version`),
    probeEndpoint(`${baseUrl}/api/v4/version`),
  ]);

  const platform: Platform | null = isGitea ? 'gitea' : isGitLab ? 'gitlab' : null;
  if (platform) {
    detectedHostPlatforms.set(normalizedHost, platform);
  }
  return platform;
}

export function parseRepoInput(input: string): ParsedRepo | null {
  return parseInput(input).parsed;
}

/**
 * Resolves custom hosts that are not in the heuristic whitelist by probing
 * their Gitea and GitLab version endpoints. Detected platforms are cached.
 */
export async function resolveRepoInput(input: string): Promise<ParsedRepo | null> {
  const attempt = parseInput(input);
  if (attempt.parsed) {
    return attempt.parsed;
  }
  if (!attempt.unknownHost) {
    return null;
  }

  const platform = await detectCustomHostPlatform(attempt.unknownHost.host);
  if (!platform) {
    return null;
  }

  return parsePathParts(platform, attempt.unknownHost.pathParts, attempt.unknownHost.host);
}

/** @deprecated Use parseRepoInput for multi-platform detection. */
export function parseGitHubRepo(input: string): GitHubParsedRepo | null {
  const parsed = parseRepoInput(input);
  if (!parsed || parsed.platform !== 'github') {
    return null;
  }

  return { owner: parsed.owner, repo: parsed.repo };
}
