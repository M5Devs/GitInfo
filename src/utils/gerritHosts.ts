export const KNOWN_GERRIT_HOSTS = new Set([
  'gerrit.wikimedia.org',
  'codereview.qt-project.org',
  'git.eclipse.org',
  'review.opendev.org',
  'gerrit.libreoffice.org',
  'review.lineageos.org',
  'review.tizen.org',
  'git.tizen.org',
  'gerrithub.io',
]);

const KNOWN_BASE_PATHS: Record<string, string> = {
  'gerrit.wikimedia.org': 'r',
  'git.eclipse.org': 'r',
  'review.tizen.org': 'gerrit',
  'git.tizen.org': 'gerrit',
};

export function isGoogleSourceHost(host: string | undefined): boolean {
  return Boolean(host && host.split('/')[0].toLowerCase().endsWith('.googlesource.com'));
}

export function isGerritHost(host: string): boolean {
  const hostname = host.toLowerCase();
  return (
    KNOWN_GERRIT_HOSTS.has(hostname) ||
    hostname.startsWith('gerrit.') ||
    hostname.startsWith('review.') ||
    isGoogleSourceHost(hostname)
  );
}

export function getGerritBasePath(host: string, pathParts: string[] = []): string {
  const hostname = host.toLowerCase();
  const known = KNOWN_BASE_PATHS[hostname];
  const first = pathParts[0]?.toLowerCase();

  if (known) {
    return known;
  }

  if (pathParts.length > 1 && (first === 'r' || first === 'gerrit')) {
    return pathParts[0];
  }

  return '';
}

export function stripGerritBasePath(host: string, pathParts: string[]): string[] {
  const basePath = getGerritBasePath(host, pathParts);
  if (!basePath) return pathParts;
  return pathParts[0]?.toLowerCase() === basePath.toLowerCase() ? pathParts.slice(1) : pathParts;
}

export interface GerritBrand {
  label: string;
  emoji: string;
}

export function getGerritBrand(host: string | undefined): GerritBrand {
  const hostname = (host || '').split('/')[0].toLowerCase();

  if (hostname.includes('wikimedia.org')) {
    return { label: 'Gerrit (Wikimedia)', emoji: '📖' };
  }
  if (hostname.includes('qt-project.org')) {
    return { label: 'Gerrit (Qt Project)', emoji: '🎨' };
  }
  if (hostname.includes('lineageos.org')) {
    return { label: 'Gerrit (LineageOS)', emoji: '👾' };
  }
  if (hostname.includes('tizen.org')) {
    return { label: 'Gerrit (Tizen)', emoji: '📱' };
  }
  if (hostname.includes('opendev.org')) {
    return { label: 'Gerrit (OpenStack)', emoji: '☁️' };
  }
  if (hostname.includes('eclipse.org')) {
    return { label: 'Gerrit (Eclipse)', emoji: '🌘' };
  }
  if (hostname.includes('libreoffice.org')) {
    return { label: 'Gerrit (LibreOffice)', emoji: '📄' };
  }
  if (isGoogleSourceHost(hostname)) {
    return { label: 'GoogleSource', emoji: '🤖' };
  }

  return { label: 'Gerrit Code Review', emoji: '⚙️' };
}
