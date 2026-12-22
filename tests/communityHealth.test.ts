import { describe, it, expect, beforeEach } from 'vitest';
import { renderCommunityHealth, type CommunityHealthElements } from '../src/communityHealth';
import type { RepoData } from '../src/api/types';

const elementIds = [
  'community-health-status',
  'issues-disabled-badge',
  'prs-disabled-badge',
  'issues-metrics-grid',
  'prs-metrics-grid',
  'issues-rate-bar',
  'prs-rate-bar',
  'stat-issues-open',
  'stat-issues-closed',
  'issue-closure-rate',
  'issue-closure-bar',
  'stat-prs-open',
  'stat-prs-merged',
  'stat-prs-closed',
  'pr-merge-rate',
  'pr-merge-bar',
  'recent-closed-issues-btn',
  'recent-merged-prs-btn',
] as const;

function setupElements(): CommunityHealthElements {
  document.body.innerHTML = elementIds
    .map((id) =>
      id.endsWith('-btn') ? `<button id="${id}"></button>` : `<div id="${id}"></div>`
    )
    .join('');

  const byId = (id: string) => document.getElementById(id) as HTMLElement;

  return {
    status: byId('community-health-status'),
    issuesDisabledBadge: byId('issues-disabled-badge'),
    prsDisabledBadge: byId('prs-disabled-badge'),
    issuesMetricsGrid: byId('issues-metrics-grid'),
    prsMetricsGrid: byId('prs-metrics-grid'),
    issuesRateBar: byId('issues-rate-bar'),
    prsRateBar: byId('prs-rate-bar'),
    statIssuesOpen: byId('stat-issues-open'),
    statIssuesClosed: byId('stat-issues-closed'),
    issueClosureRate: byId('issue-closure-rate'),
    issueClosureBar: byId('issue-closure-bar'),
    statPrsOpen: byId('stat-prs-open'),
    statPrsMerged: byId('stat-prs-merged'),
    statPrsClosed: byId('stat-prs-closed'),
    prMergeRate: byId('pr-merge-rate'),
    prMergeBar: byId('pr-merge-bar'),
    recentClosedIssuesBtn: byId('recent-closed-issues-btn') as HTMLButtonElement,
    recentMergedPrsBtn: byId('recent-merged-prs-btn') as HTMLButtonElement,
  };
}

function repoWithMetrics(
  platform: 'gitlab' | 'codeberg',
  issueMetrics: RepoData['issueMetrics']
): RepoData {
  return {
    platform,
    owner: 'acme',
    repo: 'demo',
    name: 'demo',
    description: null,
    isPrivate: false,
    stars: 0,
    forks: 0,
    openIssues: issueMetrics?.issuesOpen ?? 0,
    watchers: 0,
    sizeRawKb: 0,
    defaultBranch: 'main',
    lastPushed: '2025-01-01T00:00:00Z',
    languages: {},
    issueMetrics,
    issuesDisabled: false,
    prsDisabled: false,
  } as unknown as RepoData;
}

describe('community health rendering', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders GitLab issue and merge request counts instead of dashes', () => {
    const elements = setupElements();

    renderCommunityHealth(
      repoWithMetrics('gitlab', {
        issuesOpen: 12,
        issuesClosed: 36,
        issueClosureRate: 75,
        prsOpen: 5,
        prsMerged: 15,
        prsClosed: 5,
        prMergeRate: 60,
      }),
      elements
    );

    expect(elements.statIssuesOpen.textContent).toBe('12');
    expect(elements.statIssuesClosed.textContent).toBe('36');
    expect(elements.issueClosureRate.textContent).toBe('75.0% closure');
    expect(elements.statPrsOpen.textContent).toBe('5');
    expect(elements.statPrsMerged.textContent).toBe('15');
    expect(elements.statPrsClosed.textContent).toBe('5');
    expect(elements.prMergeRate.textContent).toBe('60.0% merge rate');
    expect(elements.status.textContent).toBe('Live API counts');
    expect(elements.status.textContent).not.toBe('Detailed counts unavailable');
  });

  it('renders Codeberg counts and merge rate instead of dashes', () => {
    const elements = setupElements();

    renderCommunityHealth(
      repoWithMetrics('codeberg', {
        issuesOpen: 4,
        issuesClosed: 10,
        issueClosureRate: 28.6,
        prsOpen: 2,
        prsMerged: 3,
        prsClosed: 3,
        prMergeRate: 50,
      }),
      elements
    );

    expect(elements.statIssuesOpen.textContent).toBe('4');
    expect(elements.statIssuesClosed.textContent).toBe('10');
    expect(elements.issueClosureRate.textContent).toBe('28.6% closure');
    expect(elements.statPrsOpen.textContent).toBe('2');
    expect(elements.statPrsMerged.textContent).toBe('3');
    expect(elements.statPrsClosed.textContent).toBe('3');
    expect(elements.prMergeRate.textContent).toBe('50.0% merge rate');
    expect(elements.status.textContent).toBe('Live API counts');
    expect(elements.statPrsMerged.textContent).not.toBe('—');
    expect(elements.prMergeRate.textContent).not.toBe('— merge rate');
  });
});
