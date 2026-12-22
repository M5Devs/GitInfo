import { fetchWithCorsFallback } from './corsProxy';
import {
  getEffectiveCodebergToken,
  getEffectiveGiteaToken,
  getEffectiveGitHubToken,
  getEffectiveGitLabToken,
} from './tokens';
import type { LanguageFileEntry } from '../utils/languages';
import type { Platform } from './types';

export interface LanguageTreeFile extends LanguageFileEntry {
  url: string;
}

export interface LanguageTreeResult {
  available: boolean;
  files: LanguageTreeFile[];
  truncated: boolean;
}

interface RawTreeEntry {
  path?: string;
  type?: string;
  size?: number;
}

function normalizeHost(platform: Platform, host?: string): string {
  const fallback =
    platform === 'gitlab'
      ? 'gitlab.com'
      : platform === 'codeberg'
        ? 'codeberg.org'
        : platform === 'gerrit'
          ? 'gerrit.wikimedia.org'
          : 'gitea.com';
  return host?.trim().replace(/^https?:\/\//i, '').replace(/\/+$/g, '') || fallback;
}

function encodeSegments(value: string): string {
  return value.split('/').map(encodeURIComponent).join('/');
}

function matchesExtensions(path: string, extensions: string[]): boolean {
  const lowerPath = path.toLowerCase();
  const basename = lowerPath.split('/').pop() || lowerPath;

  return extensions.some((extension) => {
    const lowerExtension = extension.toLowerCase();
    return lowerExtension.startsWith('.')
      ? lowerPath.endsWith(lowerExtension)
      : basename === lowerExtension;
  });
}

function buildFileUrl(
  platform: Platform,
  host: string,
  owner: string,
  repo: string,
  branch: string,
  path: string
): string {
  const ownerRepo = `${encodeSegments(owner)}/${encodeSegments(repo)}`;
  const encodedBranch = encodeSegments(branch);
  const encodedPath = encodeSegments(path);

  switch (platform) {
    case 'github':
      return `https://github.com/${ownerRepo}/blob/${encodedBranch}/${encodedPath}`;
    case 'gitlab':
      return `https://${host}/${ownerRepo}/-/blob/${encodedBranch}/${encodedPath}`;
    case 'codeberg':
    case 'gitea':
      return `https://${host}/${ownerRepo}/src/branch/${encodedBranch}/${encodedPath}`;
    case 'gerrit':
      return `https://${host}/${ownerRepo}/+/${encodedBranch}/${encodedPath}`;
  }
}

function mapTreeEntries(
  entries: RawTreeEntry[],
  platform: Platform,
  host: string,
  owner: string,
  repo: string,
  branch: string,
  extensions: string[]
): LanguageTreeFile[] {
  return entries
    .filter(
      (entry) =>
        entry.type === 'blob' &&
        typeof entry.path === 'string' &&
        matchesExtensions(entry.path, extensions)
    )
    .map((entry) => ({
      path: entry.path as string,
      size: Number(entry.size || 0),
      url: buildFileUrl(platform, host, owner, repo, branch, entry.path as string),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

function gitLabHeaders(token: string | null): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const value = token?.trim();
  if (!value) return headers;

  if (/^[a-f0-9]{64}$/i.test(value)) {
    headers.Authorization = `Bearer ${value}`;
  } else {
    headers['PRIVATE-TOKEN'] = value;
  }

  return headers;
}

function tokenHeaders(platform: Platform): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };

  switch (platform) {
    case 'github': {
      const token = getEffectiveGitHubToken();
      if (token) headers.Authorization = `Bearer ${token.trim()}`;
      return headers;
    }
    case 'gitlab':
      return gitLabHeaders(getEffectiveGitLabToken());
    case 'codeberg': {
      const token = getEffectiveCodebergToken();
      if (token) headers.Authorization = `token ${token.trim()}`;
      return headers;
    }
    case 'gitea': {
      const token = getEffectiveGiteaToken();
      if (token) headers.Authorization = `token ${token.trim()}`;
      return headers;
    }
    case 'gerrit':
      return headers;
  }
}

async function fetchGitHubTree(
  owner: string,
  repo: string,
  branch: string,
  headers: Record<string, string>,
  extensions: string[]
): Promise<LanguageTreeResult> {
  const response = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers }
  );

  if (!response.ok) return { available: false, files: [], truncated: false };

  const data = await response.json();
  const entries: RawTreeEntry[] = Array.isArray(data?.tree) ? data.tree : [];

  return {
    available: entries.length > 0,
    files: mapTreeEntries(entries, 'github', 'github.com', owner, repo, branch, extensions),
    truncated: data?.truncated === true,
  };
}

async function fetchGitLabTree(
  host: string,
  owner: string,
  repo: string,
  branch: string,
  headers: Record<string, string>,
  extensions: string[]
): Promise<LanguageTreeResult> {
  const encodedPath = encodeURIComponent(`${owner}/${repo}`);
  const entries: RawTreeEntry[] = [];
  let page = 1;
  let nextPage = true;

  while (nextPage && page <= 20) {
    const suffix = page === 1 ? '' : `&page=${page}`;
    const response = await fetchWithCorsFallback(
      `https://${host}/api/v4/projects/${encodedPath}/repository/tree?recursive=true&per_page=100${suffix}`,
      { headers }
    );

    if (!response?.ok) {
      return { available: false, files: [], truncated: false };
    }

    const batch = await response.json();
    if (!Array.isArray(batch) || batch.length === 0) break;

    entries.push(...batch);
    const nextHeader = response.headers?.get?.('x-next-page');
    nextPage = Boolean(nextHeader);
    page += 1;

    if (batch.length < 100) break;
  }

  return {
    available: entries.length > 0,
    files: mapTreeEntries(entries, 'gitlab', host, owner, repo, branch, extensions),
    truncated: false,
  };
}

async function fetchGiteaTree(
  platform: 'codeberg' | 'gitea',
  host: string,
  owner: string,
  repo: string,
  branch: string,
  headers: Record<string, string>,
  extensions: string[]
): Promise<LanguageTreeResult> {
  const response = await fetchWithCorsFallback(
    `https://${host}/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers }
  );

  if (!response?.ok) return { available: false, files: [], truncated: false };

  const data = await response.json();
  const entries: RawTreeEntry[] = Array.isArray(data?.tree) ? data.tree : [];

  return {
    available: entries.length > 0,
    files: mapTreeEntries(entries, platform, host, owner, repo, branch, extensions),
    truncated: data?.truncated === true,
  };
}

export async function getLanguageFileTree(
  platform: Platform,
  host: string | undefined,
  owner: string,
  repo: string,
  branch: string,
  extensions: string[]
): Promise<LanguageTreeResult> {
  const normalizedHost = normalizeHost(platform, host);
  const headers = tokenHeaders(platform);

  try {
    let result: LanguageTreeResult;

    switch (platform) {
      case 'github':
        result = await fetchGitHubTree(owner, repo, branch, headers, extensions);
        break;
      case 'gitlab':
        result = await fetchGitLabTree(
          normalizedHost,
          owner,
          repo,
          branch,
          headers,
          extensions
        );
        break;
      case 'codeberg':
      case 'gitea':
        result = await fetchGiteaTree(
          platform,
          normalizedHost,
          owner,
          repo,
          branch,
          headers,
          extensions
        );
        break;
      case 'gerrit':
        result = { available: false, files: [], truncated: false };
        break;
    }

    return result;
  } catch {
    return { available: false, files: [], truncated: false };
  }
}
