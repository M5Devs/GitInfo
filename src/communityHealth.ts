import type { RepoData } from './api/types';
import { formatNumber } from './utils/formatters';

export interface CommunityHealthElements {
  status: HTMLElement;
  issuesDisabledBadge: HTMLElement;
  prsDisabledBadge: HTMLElement;
  issuesMetricsGrid: HTMLElement;
  prsMetricsGrid: HTMLElement;
  issuesRateBar: HTMLElement;
  prsRateBar: HTMLElement;
  statIssuesOpen: HTMLElement;
  statIssuesClosed: HTMLElement;
  issueClosureRate: HTMLElement;
  issueClosureBar: HTMLElement;
  statPrsOpen: HTMLElement;
  statPrsMerged: HTMLElement;
  statPrsClosed: HTMLElement;
  prMergeRate: HTMLElement;
  prMergeBar: HTMLElement;
  recentClosedIssuesBtn: HTMLButtonElement;
  recentMergedPrsBtn: HTMLButtonElement;
}

function setRateBar(element: HTMLElement, rate: number | null): void {
  element.style.width = rate === null ? '0%' : `${Math.min(100, Math.max(0, rate))}%`;
}

function formatRate(rate: number | null, suffix: string): string {
  return rate === null ? `— ${suffix}` : `${rate.toFixed(1)}% ${suffix}`;
}

export function renderCommunityHealth(
  repo: RepoData,
  elements: CommunityHealthElements
): void {
  const metrics = repo.issueMetrics;
  const issuesDisabled = repo.issuesDisabled === true;
  const prsDisabled = repo.prsDisabled === true;
  const canInspectRecent =
    repo.platform === 'github' && Boolean(metrics) && !issuesDisabled && !prsDisabled;

  elements.recentClosedIssuesBtn.disabled = !canInspectRecent;
  elements.recentMergedPrsBtn.disabled = !canInspectRecent;

  if (repo.platform === 'gerrit') {
    elements.issuesDisabledBadge.classList.add('hidden');
    elements.prsDisabledBadge.classList.add('hidden');
    elements.issuesMetricsGrid.classList.remove('opacity-40');
    elements.prsMetricsGrid.classList.remove('opacity-40');
    elements.issuesRateBar.classList.add('hidden');
    elements.prsRateBar.classList.add('hidden');

    elements.statIssuesOpen.textContent = '—';
    elements.statIssuesClosed.textContent = '—';
    elements.issueClosureRate.textContent = 'External tracker';
    setRateBar(elements.issueClosureBar, null);
    elements.statPrsOpen.textContent = '—';
    elements.statPrsMerged.textContent = '—';
    elements.statPrsClosed.textContent = '—';
    elements.prMergeRate.textContent = 'External tracker';
    setRateBar(elements.prMergeBar, null);
    elements.status.textContent = 'Tracked via Gerrit / External Tracker';
    return;
  }

  elements.issuesDisabledBadge.classList.toggle('hidden', !issuesDisabled);
  elements.prsDisabledBadge.classList.toggle('hidden', !prsDisabled);
  elements.issuesMetricsGrid.classList.toggle('opacity-40', issuesDisabled);
  elements.prsMetricsGrid.classList.toggle('opacity-40', prsDisabled);
  elements.issuesRateBar.classList.toggle('hidden', issuesDisabled);
  elements.prsRateBar.classList.toggle('hidden', prsDisabled);

  if (issuesDisabled) {
    elements.statIssuesOpen.textContent = '—';
    elements.statIssuesClosed.textContent = '—';
    elements.issueClosureRate.textContent = 'Issues disabled';
    setRateBar(elements.issueClosureBar, null);
  } else if (!metrics) {
    elements.statIssuesOpen.textContent =
      repo.platform === 'github' ? '—' : formatNumber(repo.openIssues);
    elements.statIssuesClosed.textContent = '—';
    elements.issueClosureRate.textContent = '— closure';
    setRateBar(elements.issueClosureBar, null);
  } else {
    elements.statIssuesOpen.textContent = formatNumber(metrics.issuesOpen);
    elements.statIssuesClosed.textContent = formatNumber(metrics.issuesClosed);
    elements.issueClosureRate.textContent = formatRate(metrics.issueClosureRate, 'closure');
    setRateBar(elements.issueClosureBar, metrics.issueClosureRate);
  }

  if (prsDisabled) {
    elements.statPrsOpen.textContent = '—';
    elements.statPrsMerged.textContent = '—';
    elements.statPrsClosed.textContent = '—';
    elements.prMergeRate.textContent = 'Pull requests disabled';
    setRateBar(elements.prMergeBar, null);
  } else if (!metrics) {
    elements.statPrsOpen.textContent = '—';
    elements.statPrsMerged.textContent = '—';
    elements.statPrsClosed.textContent = '—';
    elements.prMergeRate.textContent = '— merge rate';
    setRateBar(elements.prMergeBar, null);
  } else {
    elements.statPrsOpen.textContent = formatNumber(metrics.prsOpen);
    elements.statPrsMerged.textContent =
      metrics.prsMerged === null ? '—' : formatNumber(metrics.prsMerged);
    elements.statPrsClosed.textContent =
      metrics.prsClosed === null ? '—' : formatNumber(metrics.prsClosed);
    elements.prMergeRate.textContent = formatRate(metrics.prMergeRate, 'merge rate');
    setRateBar(elements.prMergeBar, metrics.prMergeRate);
  }

  if (issuesDisabled && prsDisabled) {
    elements.status.textContent = 'Issues and pull requests are disabled';
  } else if (issuesDisabled) {
    elements.status.textContent = 'Issues are disabled for this repository';
  } else if (prsDisabled) {
    elements.status.textContent = 'Pull requests are disabled for this repository';
  } else if (metrics) {
    elements.status.textContent = 'Live API counts';
  } else {
    elements.status.textContent = 'Detailed counts unavailable';
  }
}
