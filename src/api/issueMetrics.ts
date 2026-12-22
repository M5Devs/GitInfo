import type { IssueMetrics, IssueMetricsResult } from './types';

export interface IssueMetricCounts {
  issuesOpen: number;
  issuesClosed: number;
  prsOpen: number;
  prsMerged: number | null;
  prsClosed: number | null;
  prMergeRate?: number | null;
}

export function roundRate(numerator: number, denominator: number): number | null {
  if (!denominator) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export function buildIssueMetrics(counts: IssueMetricCounts): IssueMetrics {
  const totalIssues = counts.issuesOpen + counts.issuesClosed;
  const totalClosedPrs =
    counts.prsMerged === null || counts.prsClosed === null
      ? null
      : counts.prsMerged + counts.prsClosed;

  return {
    issuesOpen: counts.issuesOpen,
    issuesClosed: counts.issuesClosed,
    prsOpen: counts.prsOpen,
    prsMerged: counts.prsMerged,
    prsClosed: counts.prsClosed,
    issueClosureRate: roundRate(counts.issuesClosed, totalIssues),
    prMergeRate:
      counts.prMergeRate !== undefined
        ? counts.prMergeRate
        : totalClosedPrs === null || counts.prsMerged === null
          ? null
          : roundRate(counts.prsMerged, totalClosedPrs),
  };
}

export function unavailableIssueMetrics(
  issuesDisabled: boolean,
  prsDisabled: boolean
): IssueMetricsResult {
  return {
    isAvailable: false,
    metrics: null,
    issuesDisabled,
    prsDisabled,
  };
}

export function readTotalCount(response: Response | null | undefined): number | null {
  if (!response) return null;

  const header =
    response.headers?.get?.('x-total-count') ??
    response.headers?.get?.('x-total') ??
    response.headers?.get?.('X-Total-Count') ??
    response.headers?.get?.('X-Total');

  if (header) {
    const parsed = Number(header);
    if (Number.isFinite(parsed)) return parsed;
  }

  return null;
}

export async function readJsonArray(response: Response | null | undefined): Promise<unknown[]> {
  if (!response?.ok) return [];

  try {
    const body = await response.json();
    return Array.isArray(body) ? body : [];
  } catch {
    return [];
  }
}

export async function countMergedPullRequests(
  loadPage: (page: number, limit: number) => Promise<Response | null | undefined>,
  totalClosed: number,
  pageSize = 50,
  maxPages = 5
): Promise<number | null> {
  if (totalClosed === 0) return 0;

  const pagesToFetch = Math.min(maxPages, Math.ceil(totalClosed / pageSize));
  let merged = 0;
  let sampled = 0;

  for (let page = 1; page <= pagesToFetch; page += 1) {
    const response = await loadPage(page, pageSize);
    if (!response?.ok) return null;

    const items = await readJsonArray(response);
    sampled += items.length;
    merged += items.filter((item) => {
      if (typeof item !== 'object' || item === null) return false;
      const candidate = item as { merged?: boolean; merged_at?: string | null };
      return candidate.merged === true || Boolean(candidate.merged_at);
    }).length;

    if (items.length < pageSize) break;
  }

  if (sampled === 0) return null;

  return totalClosed <= pageSize * maxPages
    ? merged
    : Math.round(totalClosed * (merged / sampled));
}
