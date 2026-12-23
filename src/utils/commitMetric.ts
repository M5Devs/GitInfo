import type { RepoData } from '../api/types';
import { formatNumber } from './formatters';

export type CommitMetricSource = Pick<
  RepoData,
  'commitsCount' | 'latestCommitSha' | 'latestCommitUrl' | 'latestCommit'
>;

export function renderCommitMetric(
  valueElement: HTMLElement,
  labelElement: HTMLElement,
  repo: CommitMetricSource
): void {
  valueElement.replaceChildren();

  if (typeof repo.commitsCount === 'number' && Number.isFinite(repo.commitsCount)) {
    labelElement.textContent = '🔨 Commits';
    valueElement.textContent = formatNumber(repo.commitsCount);
    return;
  }

  const sha = repo.latestCommitSha?.trim() || repo.latestCommit?.trim().slice(0, 7);
  if (sha) {
    labelElement.textContent = '🔨 Latest Commit';
    const badge = repo.latestCommitUrl
      ? document.createElement('a')
      : document.createElement('code');

    badge.textContent = sha;
    badge.className = repo.latestCommitUrl
      ? 'font-mono text-indigo-400 underline underline-offset-2 break-all'
      : 'font-mono text-slate-200 break-all';

    if (badge instanceof HTMLAnchorElement) {
      badge.href = repo.latestCommitUrl!;
      badge.target = '_blank';
      badge.rel = 'noopener noreferrer';
    }

    valueElement.appendChild(badge);
    return;
  }

  labelElement.textContent = '🔨 Commits';
  valueElement.textContent = '—';
}
