import { setStoredCodebergToken } from '../utils/auth';
import { buildFirstCommitMeta, type FirstCommitInfo } from '../utils/projectAge';
import { CORS_PROXY_FALLBACK_MESSAGE, CorsProxyError, fetchWithCorsFallback } from './corsProxy';
import {
  buildIssueMetrics,
  countMergedPullRequests,
  readJsonArray,
  readTotalCount,
  unavailableIssueMetrics,
} from './issueMetrics';
import { getEffectiveCodebergToken } from './tokens';
import {
  PlatformApiError,
  type IssueMetrics,
  type IssueMetricsResult,
  type IssueStateFlags,
  type PlatformDriver,
  type RepoData,
} from './types';

interface CodebergRepo {
  name: string;
  full_name?: string;
  description: string | null;
  private: boolean;
  size: number;
  stars_count: number;
  forks_count: number;
  open_issues_count: number;
  has_issues?: boolean;
  has_pull_requests?: boolean;
  watchers_count?: number;
  default_branch: string;
  created_at?: string;
  updated_at: string;
  html_url: string;
  website?: string;
  mirror_url?: string | null;
  original_url?: string | null;
  license?: string | { name?: string; spdx_id?: string; spdx?: string } | null;
  owner?: {
    login?: string;
    username?: string;
    avatar_url?: string;
  };
}

interface ForgejoCommit {
  id?: string;
  sha?: string;
  html_url?: string;
  created?: string;
  timestamp?: string;
  commit?: {
    author?: { date?: string };
    committer?: { date?: string };
  };
}

function normalizeHost(customHost?: string, fallback = 'codeberg.org'): string {
  const value = customHost?.trim().replace(/^https?:\/\//i, '').replace(/\/+$/g, '');
  return value || fallback;
}

async function fetchCodebergCount(
  url: string,
  headers: Record<string, string>,
  pageSize = 1
): Promise<number | null> {
  try {
    const response = await fetchWithCorsFallback(url, { headers });
    if (!response?.ok) return null;

    const total = readTotalCount(response);
    if (total !== null) return total;

    const items = await readJsonArray(response);
    return items.length < pageSize ? items.length : null;
  } catch {
    return null;
  }
}

async function fetchCodebergCommitsCount(
  baseUrl: string,
  headers: Record<string, string>
): Promise<number | null> {
  try {
    const response = await fetchWithCorsFallback(`${baseUrl}/commits?limit=1`, { headers });
    if (!response?.ok) return null;

    const total = readTotalCount(response);
    if (total !== null) return total;

    const items = await readJsonArray(response);
    return items.length === 0 ? 0 : null;
  } catch {
    return null;
  }
}

async function fetchCodebergFirstCommit(
  baseUrl: string,
  headers: Record<string, string>,
  commitsCount: number | null,
  webUrl: string
): Promise<FirstCommitInfo | null> {
  if (commitsCount === null || commitsCount <= 0) return null;

  try {
    const response = await fetchWithCorsFallback(
      `${baseUrl}/commits?limit=1&page=${commitsCount}`,
      { headers }
    );
    if (!response?.ok) return null;

    const body = await response.json();
    if (!Array.isArray(body) || body.length === 0) return null;

    const commit = body[0] as ForgejoCommit;
    const date =
      commit.commit?.author?.date ||
      commit.commit?.committer?.date ||
      commit.created ||
      commit.timestamp;
    const sha = commit.sha || commit.id;
    const url = commit.html_url || (sha ? `${webUrl}/commit/${sha}` : undefined);

    return date || url ? { date, url } : null;
  } catch {
    return null;
  }
}

async function fetchCodebergIssueMetrics(
  baseUrl: string,
  headers: Record<string, string>,
  state: IssueStateFlags
): Promise<IssueMetricsResult> {
  const issuesDisabled = state.issuesDisabled === true;
  const prsDisabled = state.prsDisabled === true;

  if (issuesDisabled && prsDisabled) {
    return unavailableIssueMetrics(true, true);
  }

  const [issuesOpen, issuesClosed, prsOpen, prsClosed] = await Promise.all([
    issuesDisabled
      ? Promise.resolve(0)
      : fetchCodebergCount(`${baseUrl}/issues?type=issues&state=open&limit=1`, headers),
    issuesDisabled
      ? Promise.resolve(0)
      : fetchCodebergCount(`${baseUrl}/issues?type=issues&state=closed&limit=1`, headers),
    prsDisabled
      ? Promise.resolve(0)
      : fetchCodebergCount(`${baseUrl}/pulls?state=open&limit=1`, headers),
    prsDisabled
      ? Promise.resolve(0)
      : fetchCodebergCount(`${baseUrl}/pulls?state=closed&limit=1`, headers),
  ]);

  const issuesAvailable =
    issuesDisabled || (issuesOpen !== null && issuesClosed !== null);
  const prsAvailable = prsDisabled || (prsOpen !== null && prsClosed !== null);

  if (!issuesAvailable && !prsAvailable) {
    return unavailableIssueMetrics(issuesDisabled, prsDisabled);
  }

  let prsMerged: number | null = prsDisabled ? 0 : null;
  if (!prsDisabled && prsClosed !== null) {
    prsMerged = await countMergedPullRequests(
      (page, limit) =>
        fetchWithCorsFallback(`${baseUrl}/pulls?state=closed&limit=${limit}&page=${page}`, {
          headers,
        }),
      prsClosed,
      50,
      1
    );
  }

  let closedWithoutMerged: number | null = 0;
  if (!prsDisabled) {
    closedWithoutMerged =
      prsClosed === null || prsMerged === null
        ? null
        : Math.max(0, prsClosed - prsMerged);
  }

  return {
    isAvailable: true,
    metrics: buildIssueMetrics({
      issuesOpen: issuesOpen ?? 0,
      issuesClosed: issuesClosed ?? 0,
      prsOpen: prsOpen ?? 0,
      prsMerged,
      prsClosed: closedWithoutMerged,
    }),
    issuesDisabled,
    prsDisabled,
  };
}

export class CodebergDriver implements PlatformDriver {
  readonly platform = 'codeberg' as const;

  async fetchRepo(
    owner: string,
    repo: string,
    tokenOverride?: string,
    customHost?: string
  ): Promise<RepoData> {
    const token = tokenOverride !== undefined ? tokenOverride : getEffectiveCodebergToken();
    const host = normalizeHost(customHost);
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    if (token) {
      headers.Authorization = `token ${token.trim()}`;
    }

    const baseUrl = `https://${host}/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

    try {
      const repoRes = await fetchWithCorsFallback(baseUrl, { headers });

      if (!repoRes.ok) {
        if (repoRes.status === 401) {
          setStoredCodebergToken(null);
          throw new PlatformApiError(
            'codeberg',
            'Codeberg token invalid or expired. It was removed from the Vault.',
            401
          );
        }
        if (repoRes.status === 404) {
          throw new PlatformApiError(
            'codeberg',
            `Repository "${owner}/${repo}" was not found or is private.`,
            404
          );
        }
        if (repoRes.status === 403) {
          throw new PlatformApiError(
            'codeberg',
            'This Codeberg repository is private or requires explicit access.',
            403
          );
        }
        if (repoRes.status === 429) {
          throw new PlatformApiError(
            'codeberg',
            'Codeberg API rate limit exceeded. Add a Codeberg token in the Vault to continue.',
            429,
            { isRateLimit: true }
          );
        }

        throw new PlatformApiError(
          'codeberg',
          `Codeberg API error (${repoRes.status}): ${repoRes.statusText}`,
          repoRes.status
        );
      }

      const repoData: CodebergRepo = await repoRes.json();
      let languages: Record<string, number> = {};

      try {
        const languagesRes = await fetchWithCorsFallback(`${baseUrl}/languages`, { headers });
        if (languagesRes.ok) {
          languages = await languagesRes.json();
        }
      } catch {
        languages = {};
      }

      const issuesDisabled = repoData.has_issues === false;
      const prsDisabled = repoData.has_pull_requests === false;
      const issueResult = await fetchCodebergIssueMetrics(baseUrl, headers, {
        issuesDisabled,
        prsDisabled,
      });
      const issueMetrics = issueResult.isAvailable ? issueResult.metrics : null;
      const commitsCount = await fetchCodebergCommitsCount(baseUrl, headers);
      const firstCommit = await fetchCodebergFirstCommit(
        baseUrl,
        headers,
        commitsCount,
        repoData.html_url || `https://${host}/${owner}/${repo}`
      );

      return normalizeCodebergRepo(
        repoData,
        languages,
        issueMetrics,
        issuesDisabled,
        prsDisabled,
        owner,
        repo,
        host,
        commitsCount,
        firstCommit
      );
    } catch (error) {
      if (error instanceof PlatformApiError) {
        throw error;
      }

      if (error instanceof CorsProxyError) {
        throw new PlatformApiError('codeberg', CORS_PROXY_FALLBACK_MESSAGE, 0, {
          isCorsBlocked: true,
        });
      }

      throw new PlatformApiError(
        'codeberg',
        'Network error. Please check your internet connection and try again.',
        0
      );
    }
  }

  async getIssuesAndPrs(
    owner: string,
    repo: string,
    tokenOverride?: string,
    customHost?: string,
    state?: IssueStateFlags
  ): Promise<IssueMetricsResult> {
    const token = tokenOverride !== undefined ? tokenOverride : getEffectiveCodebergToken();
    const host = normalizeHost(customHost);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `token ${token.trim()}`;
    const baseUrl = `https://${host}/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

    if (state) {
      return fetchCodebergIssueMetrics(baseUrl, headers, state);
    }

    try {
      const response = await fetchWithCorsFallback(baseUrl, { headers });
      if (!response?.ok) {
        return { isAvailable: false, metrics: null, issuesDisabled: false, prsDisabled: false };
      }

      const repoData = (await response.json()) as CodebergRepo;
      return fetchCodebergIssueMetrics(baseUrl, headers, {
        issuesDisabled: repoData.has_issues === false,
        prsDisabled: repoData.has_pull_requests === false,
      });
    } catch {
      return { isAvailable: false, metrics: null, issuesDisabled: false, prsDisabled: false };
    }
  }
}

function normalizeLicense(license: CodebergRepo['license']): string {
  if (!license) return 'No License';
  if (typeof license === 'string') return license || 'No License';
  return license.spdx_id || license.spdx || license.name || 'No License';
}

function normalizeCodebergRepo(
  repoData: CodebergRepo,
  languages: Record<string, number>,
  issueMetrics: IssueMetrics | null,
  issuesDisabled: boolean,
  prsDisabled: boolean,
  fallbackOwner: string,
  fallbackRepo: string,
  host: string,
  commitsCount: number | null = null,
  firstCommit: FirstCommitInfo | null = null
): RepoData {
  const owner = repoData.owner?.login || repoData.owner?.username || fallbackOwner;
  const repo = repoData.name || fallbackRepo;
  const branch = repoData.default_branch || 'main';
  const firstCommitMeta = buildFirstCommitMeta(
    firstCommit?.date || repoData.created_at,
    firstCommit?.url
  );

  return {
    platform: 'codeberg',
    host,
    owner,
    repo,
    name: repoData.name || repo,
    description: repoData.description || '',
    isPrivate: repoData.private === true,
    sizeRawKb: repoData.size || 0,
    stars: repoData.stars_count || 0,
    forks: repoData.forks_count || 0,
    openIssues: issuesDisabled ? 0 : issueMetrics?.issuesOpen ?? repoData.open_issues_count ?? 0,
    commitsCount: commitsCount ?? undefined,
    ...firstCommitMeta,
    issueMetrics,
    issuesDisabled,
    prsDisabled,
    watchers: repoData.watchers_count,
    license: normalizeLicense(repoData.license),
    defaultBranch: branch,
    lastPushed: repoData.updated_at || '',
    languages,
    zipDownloadUrl: `https://${host}/${owner}/${repo}/archive/${branch}.zip`,
    shallowCloneUrl: `https://${host}/${owner}/${repo}.git`,
    htmlUrl: repoData.html_url || `https://${host}/${owner}/${repo}`,
    avatarUrl: repoData.owner?.avatar_url || '',
    homepage: repoData.website || null,
    mirrorUrl: repoData.mirror_url || undefined,
    originalUrl: repoData.original_url || undefined,
  };
}
