import type { Platform } from '../api/types';
import {
  getGerritBasePath,
  isGerritHost,
  isGoogleSourceHost,
  stripGerritBasePath,
} from './gerritHosts';

export interface MirrorInfo {
  platform: Platform;
  host: string;
  target: string;
  canonicalUrl: string;
  label: string;
  basePath?: string;
}

interface MirrorEndpoint {
  platform: Platform;
  host: string;
  target: string;
  basePath?: string;
}

const DEFAULT_HOSTS: Record<Platform, string> = {
  github: 'github.com',
  gitlab: 'gitlab.com',
  codeberg: 'codeberg.org',
  gitea: 'gitea.com',
  gerrit: 'gerrit.wikimedia.org',
};

const PLATFORM_ALIASES: Record<string, Platform> = {
  github: 'github',
  gitlab: 'gitlab',
  codeberg: 'codeberg',
  gitea: 'gitea',
  gerrit: 'gerrit',
  googlesource: 'gerrit',
  'google-source': 'gerrit',
  'google source': 'gerrit',
};

const CURATED_MIRROR_PAIRS: Array<[MirrorEndpoint, MirrorEndpoint]> = [
  [
    { platform: 'gerrit', host: 'chromium.googlesource.com', target: 'chromium/src' },
    { platform: 'github', host: 'github.com', target: 'chromium/chromium' },
  ],
  [
    { platform: 'gitea', host: 'projects.blender.org', target: 'blender/blender' },
    { platform: 'github', host: 'github.com', target: 'blender/blender' },
  ],
  [
    { platform: 'gitea', host: 'gitea.com', target: 'gitea/gitea-mirror' },
    { platform: 'github', host: 'github.com', target: 'go-gitea/gitea' },
  ],
];

function normalizePlatform(value: string): Platform | null {
  const key = value.trim().toLowerCase();
  return PLATFORM_ALIASES[key] ?? null;
}

function normalizeHost(value: string | undefined, platform: Platform): string {
  const host = (value || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0];

  return host || DEFAULT_HOSTS[platform];
}

function normalizeTarget(value: string): string {
  return value
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.git$/i, '')
    .replace(/\/+/g, '/');
}

function endpointKey(endpoint: MirrorEndpoint): string {
  return [
    endpoint.platform,
    normalizeHost(endpoint.host, endpoint.platform),
    normalizeTarget(endpoint.target).toLowerCase(),
  ].join('|');
}

function buildCanonicalUrl(endpoint: MirrorEndpoint): string {
  const host = normalizeHost(endpoint.host, endpoint.platform);
  const basePath = endpoint.basePath?.replace(/^\/+|\/+$/g, '');
  return `https://${host}${basePath ? `/${basePath}` : ''}/${normalizeTarget(endpoint.target)}`;
}

function getMirrorPlatformLabel(platform: Platform, host: string): string {
  switch (platform) {
    case 'github':
      return 'GitHub';
    case 'gitlab':
      return 'GitLab';
    case 'codeberg':
      return 'Codeberg';
    case 'gitea':
      return 'Gitea';
    case 'gerrit':
      return isGoogleSourceHost(host) ? 'GoogleSource' : 'Gerrit';
  }
}

function toMirrorInfo(endpoint: MirrorEndpoint): MirrorInfo {
  const host = normalizeHost(endpoint.host, endpoint.platform);
  const target = normalizeTarget(endpoint.target);
  const basePath = endpoint.basePath?.replace(/^\/+|\/+$/g, '') || undefined;

  return {
    platform: endpoint.platform,
    host,
    target,
    canonicalUrl: buildCanonicalUrl({ ...endpoint, host, target, basePath }),
    label: getMirrorPlatformLabel(endpoint.platform, host),
    ...(basePath ? { basePath } : {}),
  };
}

function matchesEndpoint(endpoint: MirrorEndpoint, current: MirrorEndpoint): boolean {
  return endpointKey(endpoint) === endpointKey(current);
}

function findCuratedMirror(current: MirrorEndpoint): MirrorInfo | null {
  for (const [left, right] of CURATED_MIRROR_PAIRS) {
    if (matchesEndpoint(left, current)) return toMirrorInfo(right);
    if (matchesEndpoint(right, current)) return toMirrorInfo(left);
  }
  return null;
}

function findGnomeMirror(current: MirrorEndpoint): MirrorInfo | null {
  const host = normalizeHost(current.host, current.platform);
  const target = normalizeTarget(current.target);

  if (current.platform === 'gitlab' && host === 'gitlab.gnome.org') {
    const [group, repo, ...rest] = target.split('/');
    if (group?.toLowerCase() === 'gnome' && repo && rest.length === 0) {
      return toMirrorInfo({
        platform: 'github',
        host: 'github.com',
        target: `GNOME/${repo}`,
      });
    }
  }

  if (current.platform === 'github' && host === 'github.com') {
    const [group, repo, ...rest] = target.split('/');
    if (group?.toLowerCase() === 'gnome' && repo && rest.length === 0) {
      return toMirrorInfo({
        platform: 'gitlab',
        host: 'gitlab.gnome.org',
        target: `GNOME/${repo}`,
      });
    }
  }

  return null;
}

function detectUrlPlatform(host: string): Platform | null {
  const normalized = host.toLowerCase();

  if (isGerritHost(normalized)) return 'gerrit';
  if (normalized === 'github.com') return 'github';
  if (normalized === 'codeberg.org') return 'codeberg';
  if (
    normalized === 'gitea.com' ||
    normalized === 'projects.blender.org' ||
    normalized.includes('gitea.') ||
    normalized.includes('forgejo.')
  ) {
    return 'gitea';
  }
  if (normalized === 'gitlab.com' || normalized.includes('gitlab.')) return 'gitlab';
  return null;
}

function parseRepositoryUrl(value?: string): MirrorEndpoint | null {
  const raw = value?.trim();
  if (!raw) return null;

  const normalized = raw.replace(/^git@([^:]+):(.+)$/i, 'https://$1/$2');
  const withProtocol = /^https?:\/\//i.test(normalized)
    ? normalized
    : `https://${normalized.replace(/^\/+/, '')}`;

  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const platform = detectUrlPlatform(host);
  if (!platform) return null;

  let pathParts = parsed.pathname
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });

  let basePath: string | undefined;
  if (platform === 'gerrit') {
    basePath = getGerritBasePath(host, pathParts) || undefined;
    pathParts = stripGerritBasePath(host, pathParts);
  } else if (platform === 'gitlab') {
    const separatorIndex = pathParts.indexOf('-');
    if (separatorIndex >= 0) {
      pathParts = pathParts.slice(0, separatorIndex);
    }
  }

  if (pathParts.length < 2) return null;

  const target = normalizeTarget(pathParts.join('/'));
  if (!target || target.split('/').length < 2) return null;

  return { platform, host, target, ...(basePath ? { basePath } : {}) };
}

function parseDescriptionMirror(description?: string): string | undefined {
  if (!description) return undefined;

  const match = description.match(
    /\bmirror(?:ed)?\s+of\s*:?\s+(https?:\/\/[^\s<>"']+)/i
  );
  return match?.[1]?.replace(/[),.;!?]+$/g, '');
}

function resolveUrlMirror(current: MirrorEndpoint, value?: string): MirrorInfo | null {
  const parsed = parseRepositoryUrl(value);
  if (!parsed || matchesEndpoint(parsed, current)) return null;
  return toMirrorInfo(parsed);
}

export function findRepositoryMirror(
  platform: string,
  host: string,
  target: string,
  description?: string,
  mirrorUrl?: string
): MirrorInfo | null {
  const normalizedPlatform = normalizePlatform(platform);
  const normalizedTarget = normalizeTarget(target || '');
  if (!normalizedPlatform || !normalizedTarget) return null;

  const current: MirrorEndpoint = {
    platform: normalizedPlatform,
    host: normalizeHost(host, normalizedPlatform),
    target: normalizedTarget,
  };

  const curated = findCuratedMirror(current);
  if (curated) return curated;

  const gnome = findGnomeMirror(current);
  if (gnome) return gnome;

  const descriptionUrl = parseDescriptionMirror(description);
  const descriptionMirror = resolveUrlMirror(current, descriptionUrl);
  if (descriptionMirror) return descriptionMirror;

  return resolveUrlMirror(current, mirrorUrl);
}
