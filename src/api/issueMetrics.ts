import type { IssueMetrics, IssueMetricsResult } from './types';

export interface IssueMetricCounts {
  issuesOpen: number;
  issuesClosed: number;
  prsOpen: number;
  prsMerged: number | null;
  prsClosed: number | null;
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
      totalClosedPrs === null || counts.prsMerged === null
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
  if (totalClosed > pageSize * maxPages) return null;

  let merged = 0;
  for (let page = 1; page <= maxPages; page += 1) {
    const response = await loadPage(page, pageSize);
    if (!response?.ok) return null;

    const items = await readJsonArray(response);
    merged += items.filter(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        'merged_at' in item &&
        Boolean((item as { merged_at?: string | null }).merged_at)
    ).length;

    if (items.length < pageSize) break;
  }

  return merged;
}
