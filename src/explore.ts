import { navigateTo } from './router';
import { formatNumber } from './utils/formatters';

export interface RankingRepo {
  rank: number;
  name: string;
  full_name: string;
  owner: string;
  avatar_url: string;
  html_url: string;
  stars: number;
  forks: number;
  language: string | null;
  description: string;
}

export interface CategoryRankings {
  category: string;
  label: string;
  title: string;
  source?: string;
  lastUpdated?: string;
  repos: RankingRepo[];
}

export interface RankingCategory {
  slug: string;
  label: string;
  title: string;
}

const category = (slug: string, label: string): RankingCategory => ({
  slug,
  label,
  title: `Top 100 ${label} Repositories`,
});

export const DEFAULT_CATEGORY = 'top-100-stars';

export const RANKING_CATEGORIES: RankingCategory[] = [
  {
    slug: DEFAULT_CATEGORY,
    label: 'Top 100 Stars',
    title: 'Top 100 Starred Repositories',
  },
  {
    slug: 'top-100-forks',
    label: 'Top 100 Forks',
    title: 'Top 100 Forked Repositories',
  },
  category('typescript', 'TypeScript'),
  category('javascript', 'JavaScript'),
  category('python', 'Python'),
  category('rust', 'Rust'),
  category('go', 'Go'),
  category('c', 'C'),
  category('cpp', 'C++'),
  category('csharp', 'C#'),
  category('dart', 'Dart'),
  category('actionscript', 'ActionScript'),
  category('html', 'HTML'),
  category('css', 'CSS'),
  category('php', 'PHP'),
  category('swift', 'Swift'),
  category('kotlin', 'Kotlin'),
  category('ruby', 'Ruby'),
  category('shell', 'Shell'),
];

const SLUG_LABELS: Record<string, string> = {
  cpp: 'C++',
  csharp: 'C#',
  html: 'HTML',
  css: 'CSS',
  php: 'PHP',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  actionscript: 'ActionScript',
};

export function resolveCategorySlug(slug?: string | null): string {
  const normalized = (slug || '').trim().toLowerCase();
  return normalized || DEFAULT_CATEGORY;
}

function humanizeSlug(slug: string): string {
  if (SLUG_LABELS[slug]) return SLUG_LABELS[slug];
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function getCategoryMeta(slug?: string | null): RankingCategory {
  const normalized = resolveCategorySlug(slug);
  return (
    RANKING_CATEGORIES.find((entry) => entry.slug === normalized) ?? {
      slug: normalized,
      label: humanizeSlug(normalized),
      title: `Top 100 ${humanizeSlug(normalized)} Repositories`,
    }
  );
}

export function getRankingsUrl(slug: string): string {
  const path = `/data/rankings/${resolveCategorySlug(slug)}.json`;
  if (typeof window !== 'undefined' && window.location && window.location.origin) {
    return new URL(path, window.location.origin).toString();
  }
  return `https://gitinfo.pages.dev${path}`;
}

export function updateDocumentTitle(slug: string): void {
  if (typeof document === 'undefined') return;
  document.title = `${getCategoryMeta(slug).title} — GitInfo`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function normalizeRepo(raw: Record<string, unknown>, index: number): RankingRepo {
  const ownerField = raw.owner as string | { login?: string; avatar_url?: string } | undefined;
  const owner =
    (typeof ownerField === 'string' ? ownerField : ownerField?.login) ||
    String(raw.full_name || '').split('/')[0] ||
    'unknown';
  const fullName = String(raw.full_name || `${owner}/${raw.name || ''}`);
  const repoName = String(raw.name || fullName.split('/')[1] || fullName);

  return {
    rank: Number(raw.rank ?? index + 1),
    name: repoName,
    full_name: fullName,
    owner,
    avatar_url:
      String(raw.avatar_url || (typeof ownerField === 'object' ? ownerField?.avatar_url : '') || '') ||
      `https://github.com/${owner}.png?size=80`,
    html_url: String(raw.html_url || `https://github.com/${fullName}`),
    stars: Number(raw.stars ?? raw.stargazers_count ?? 0),
    forks: Number(raw.forks ?? raw.forks_count ?? 0),
    language: raw.language ? String(raw.language) : null,
    description: String(raw.description || ''),
  };
}

export async function fetchCategoryRankings(slug: string): Promise<CategoryRankings | null> {
  const normalized = resolveCategorySlug(slug);
  const meta = getCategoryMeta(normalized);

  try {
    const response = await fetch(getRankingsUrl(normalized));
    if (!response.ok) return null;

    const data = await response.json();
    const rawRepos = Array.isArray(data) ? data : data?.repos;
    if (!Array.isArray(rawRepos)) return null;

    return {
      category: (!Array.isArray(data) && data?.category) || normalized,
      label: (!Array.isArray(data) && data?.label) || meta.label,
      title: (!Array.isArray(data) && data?.title) || meta.title,
      source: !Array.isArray(data) ? data?.source : undefined,
      lastUpdated: !Array.isArray(data) ? data?.lastUpdated : undefined,
      repos: rawRepos.map((repo: Record<string, unknown>, index: number) =>
        normalizeRepo(repo, index),
      ),
    };
  } catch {
    return null;
  }
}

function renderCategoryChip(entry: RankingCategory, activeSlug: string): string {
  const isActive = entry.slug === activeSlug;
  const classes = isActive
    ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
    : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white hover:bg-slate-700';

  return `
    <a
      href="/explore/${entry.slug}"
      data-link
      data-category="${entry.slug}"
      class="category-chip shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${classes}"
      ${isActive ? 'aria-current="page"' : ''}
    >${escapeHtml(entry.label)}</a>
  `;
}

export function renderExploreHTML(slug: string = DEFAULT_CATEGORY): string {
  const activeSlug = resolveCategorySlug(slug);
  const meta = getCategoryMeta(activeSlug);

  return `
    <div class="flex flex-col gap-6 sm:gap-8 max-w-full">
      <div class="text-center space-y-2 max-w-2xl mx-auto">
        <h1 class="text-2xl sm:text-4xl font-extrabold tracking-tight bg-gradient-to-r from-white via-indigo-100 to-slate-400 bg-clip-text text-transparent">
          🏆 ${escapeHtml(meta.title)}
        </h1>
        <p class="text-xs sm:text-base text-slate-400">
          Ranked by GitHub stars from the EvanLi/Github-Ranking dataset. Inspect any repository's size and health with one click.
        </p>
      </div>

      <div class="bg-slate-900/80 border border-slate-800 rounded-2xl p-3 sm:p-4 shadow-xl">
        <div
          id="category-chips"
          class="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]"
          aria-label="Ranking categories"
        >
          ${RANKING_CATEGORIES.map((entry) => renderCategoryChip(entry, activeSlug)).join('')}
        </div>
      </div>

      <div class="bg-slate-900/60 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        <div class="overflow-x-auto">
          <table class="w-full min-w-[680px] text-left border-collapse">
            <thead class="bg-slate-950/80 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th scope="col" class="px-4 py-3 font-bold w-16">Rank</th>
                <th scope="col" class="px-4 py-3 font-bold">Repository</th>
                <th scope="col" class="px-4 py-3 font-bold text-right w-28">Stars</th>
                <th scope="col" class="px-4 py-3 font-bold text-right w-28">Forks</th>
                <th scope="col" class="px-4 py-3 font-bold text-right w-28">Inspect</th>
              </tr>
            </thead>
            <tbody id="rankings-table-body" class="divide-y divide-slate-800/80">
              <tr>
                <td colspan="5" class="px-4 py-12">
                  <div class="flex items-center justify-center gap-3" role="status" aria-live="polite">
                    <span class="rankings-spinner inline-block h-5 w-5 rounded-full border-2 border-slate-700 border-t-indigo-400 animate-spin"></span>
                    <span class="text-xs text-slate-400 font-mono">Loading ${escapeHtml(meta.label)} rankings…</span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="flex flex-col sm:flex-row items-center justify-between gap-2 px-1">
        <span id="rankings-count-label" class="text-xs text-slate-400 font-mono">
          Loading ${escapeHtml(meta.label)}…
        </span>
        <span id="rankings-updated" class="text-[11px] text-slate-500 font-mono"></span>
      </div>
    </div>
  `;
}

function renderLoadingRow(label: string): string {
  return `
    <tr>
      <td colspan="5" class="px-4 py-12">
        <div class="flex items-center justify-center gap-3" role="status" aria-live="polite">
          <span class="rankings-spinner inline-block h-5 w-5 rounded-full border-2 border-slate-700 border-t-indigo-400 animate-spin"></span>
          <span class="text-xs text-slate-400 font-mono">Loading ${escapeHtml(label)} rankings…</span>
        </div>
      </td>
    </tr>
  `;
}

function renderEmptyRow(message: string, hint = ''): string {
  return `
    <tr>
      <td colspan="5" class="px-4 py-12 text-center">
        <p class="text-sm text-slate-300 font-semibold">${escapeHtml(message)}</p>
        ${hint ? `<p class="text-xs text-slate-500 mt-1">${escapeHtml(hint)}</p>` : ''}
      </td>
    </tr>
  `;
}

export function renderRankingRows(repos: RankingRepo[]): string {
  if (repos.length === 0) {
    return renderEmptyRow('No repositories found for this category.');
  }

  return repos
    .map((repo) => {
      const repoHref = escapeHtml(repo.html_url);
      const inspectHref = `/?repo=${encodeURIComponent(repo.full_name)}`;
      const languageBadge = repo.language
        ? `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-indigo-300 border border-slate-700">${escapeHtml(repo.language)}</span>`
        : '';

      return `
        <tr class="ranking-row hover:bg-slate-900/80 transition-colors">
          <td class="px-4 py-3 align-middle">
            <span class="font-mono text-sm font-extrabold text-indigo-400/90">#${repo.rank}</span>
          </td>
          <td class="px-4 py-3 align-middle">
            <div class="flex items-center gap-3 min-w-0">
              <img
                src="${escapeHtml(repo.avatar_url)}"
                alt="${escapeHtml(repo.owner)}"
                class="w-8 h-8 rounded-lg border border-slate-800 bg-slate-950 shrink-0"
                loading="lazy"
                width="32"
                height="32"
              />
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <a
                    href="${repoHref}"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-sm font-bold text-white hover:text-indigo-400 transition-colors truncate"
                  >${escapeHtml(repo.full_name)}</a>
                  ${languageBadge}
                </div>
                <p class="text-xs text-slate-500 truncate max-w-[420px] mt-0.5">
                  ${escapeHtml(repo.description || 'No description provided.')}
                </p>
              </div>
            </div>
          </td>
          <td class="px-4 py-3 align-middle text-right font-mono text-xs text-slate-300 whitespace-nowrap">
            ⭐ ${formatNumber(repo.stars)}
          </td>
          <td class="px-4 py-3 align-middle text-right font-mono text-xs text-slate-400 whitespace-nowrap">
            🍴 ${formatNumber(repo.forks)}
          </td>
          <td class="px-4 py-3 align-middle text-right">
            <a
              href="${inspectHref}"
              data-link
              data-repo="${escapeHtml(repo.full_name)}"
              class="inspect-repo-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 text-xs font-semibold transition-all whitespace-nowrap"
            >Inspect <span aria-hidden="true">→</span></a>
          </td>
        </tr>
      `;
    })
    .join('');
}

function bindInspectButtons(root: ParentNode): void {
  root.querySelectorAll<HTMLAnchorElement>('.inspect-repo-btn').forEach((button) => {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const repo = button.getAttribute('data-repo');
      if (repo) navigateTo(`/?repo=${encodeURIComponent(repo)}`);
    });
  });
}

function bindCategoryChips(root: HTMLElement): void {
  root.querySelectorAll<HTMLAnchorElement>('.category-chip').forEach((chip) => {
    chip.addEventListener('click', (event) => {
      event.preventDefault();
      const href = chip.getAttribute('href');
      if (href) navigateTo(href);
    });
  });
}

function formatLastUpdated(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

let activeRequest = 0;

export async function initExploreEvents(
  container: HTMLElement,
  slug: string = DEFAULT_CATEGORY,
): Promise<void> {
  const activeSlug = resolveCategorySlug(slug);
  const meta = getCategoryMeta(activeSlug);
  const requestId = ++activeRequest;

  container.dataset.category = activeSlug;
  updateDocumentTitle(activeSlug);
  bindCategoryChips(container);

  const tableBody = container.querySelector('#rankings-table-body') as HTMLElement | null;
  const countLabel = container.querySelector('#rankings-count-label') as HTMLElement | null;
  const updatedLabel = container.querySelector('#rankings-updated') as HTMLElement | null;

  if (!tableBody) return;

  tableBody.innerHTML = renderLoadingRow(meta.label);
  if (countLabel) countLabel.textContent = `Loading ${meta.label}…`;
  if (updatedLabel) updatedLabel.textContent = '';

  const data = await fetchCategoryRankings(activeSlug);

  // A newer navigation replaced this request; ignore the stale response.
  if (requestId !== activeRequest || container.dataset.category !== activeSlug) return;

  if (!data) {
    tableBody.innerHTML = renderEmptyRow(
      `Unable to load ${meta.label} rankings.`,
      'The rankings file may not exist yet. Run "node scripts/sync-rankings.js" to generate it.',
    );
    if (countLabel) countLabel.textContent = 'Rankings unavailable';
    return;
  }

  tableBody.innerHTML = renderRankingRows(data.repos);
  bindInspectButtons(tableBody);

  if (countLabel) {
    countLabel.textContent = `Showing ${data.repos.length} ${
      data.repos.length === 1 ? 'repository' : 'repositories'
    }`;
  }
  if (updatedLabel) {
    const updated = formatLastUpdated(data.lastUpdated);
    updatedLabel.textContent = updated
      ? `Updated ${updated} • Source: EvanLi/Github-Ranking`
      : 'Source: EvanLi/Github-Ranking';
  }
}
