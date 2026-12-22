import { navigateTo } from './router';
import { formatNumber } from './utils/formatters';
import { LANGUAGE_CATALOG, getLanguageColor } from './utils/languages';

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
  size?: number;
  sizeFormatted?: string;
  weightTier?: string;
}

export interface CategoryRankings {
  category: string;
  label: string;
  title: string;
  source?: string;
  lastUpdated?: string;
  note?: string;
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

export const PILLAR_CATEGORIES: RankingCategory[] = [
  {
    slug: DEFAULT_CATEGORY,
    label: '⭐ Most Starred',
    title: 'Top 100 Starred Repositories',
  },
  {
    slug: 'top-100-forks',
    label: '🍴 Most Forked',
    title: 'Top 100 Forked Repositories',
  },
  {
    slug: 'heaviest',
    label: '🕳️ Heaviest Titans',
    title: 'Top 100 Heaviest Repositories',
  },
  {
    slug: 'lightest',
    label: '🪶 Featherweight',
    title: 'Top 100 Featherweight Repositories',
  },
];

export const PILLAR_SLUGS = PILLAR_CATEGORIES.map((entry) => entry.slug);
export const QUICK_PICK_SLUGS = PILLAR_SLUGS;

export const RANKING_CATEGORIES: RankingCategory[] = [
  ...PILLAR_CATEGORIES,
  ...LANGUAGE_CATALOG.map((entry) => category(entry.slug, entry.name)),
];

const LANGUAGE_SLUGS = new Set(LANGUAGE_CATALOG.map((entry) => entry.slug));
const CORE_SLUGS = new Set(PILLAR_SLUGS);

const SLUG_LABELS: Record<string, string> = Object.fromEntries(
  LANGUAGE_CATALOG.map((entry) => [entry.slug, entry.name]),
);

export function isLanguageCategory(slug?: string | null): boolean {
  return LANGUAGE_SLUGS.has(resolveCategorySlug(slug));
}

export function isCoreCategory(slug?: string | null): boolean {
  return CORE_SLUGS.has(resolveCategorySlug(slug));
}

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
    size: raw.size !== undefined ? Number(raw.size) : undefined,
    sizeFormatted: raw.sizeFormatted ? String(raw.sizeFormatted) : undefined,
    weightTier: raw.weightTier ? String(raw.weightTier) : undefined,
  };
}

function emptyCatalogPayload(
  slug: string,
  meta: RankingCategory,
): CategoryRankings {
  return {
    category: slug,
    label: meta.label,
    title: meta.title,
    repos: [],
  };
}

export async function fetchCategoryRankings(slug: string): Promise<CategoryRankings | null> {
  const normalized = resolveCategorySlug(slug);
  const meta = getCategoryMeta(normalized);

  try {
    const response = await fetch(getRankingsUrl(normalized));
    if (!response.ok) {
      if (response.status === 404 && (isLanguageCategory(normalized) || isCoreCategory(normalized))) {
        return emptyCatalogPayload(normalized, meta);
      }
      return null;
    }

    let data: any;
    try {
      data = await response.json();
    } catch {
      return isLanguageCategory(normalized) || isCoreCategory(normalized)
        ? emptyCatalogPayload(normalized, meta)
        : null;
    }

    const rawRepos = Array.isArray(data) ? data : data?.repos;
    if (!Array.isArray(rawRepos)) {
      return isLanguageCategory(normalized) || isCoreCategory(normalized)
        ? emptyCatalogPayload(normalized, meta)
        : null;
    }

    return {
      category: (!Array.isArray(data) && data?.category) || normalized,
      label: (!Array.isArray(data) && data?.label) || meta.label,
      title: (!Array.isArray(data) && data?.title) || meta.title,
      source: !Array.isArray(data) ? data?.source : undefined,
      lastUpdated: !Array.isArray(data) ? data?.lastUpdated : undefined,
      note: !Array.isArray(data) ? data?.note : undefined,
      repos: rawRepos.map((repo: Record<string, unknown>, index: number) =>
        normalizeRepo(repo, index),
      ),
    };
  } catch {
    return null;
  }
}

function getCategoryDescription(slug: string): string {
  switch (slug) {
    case 'top-100-forks':
      return 'Ranked by GitHub forks from live repository data. Inspect any repository with one click.';
    case 'heaviest':
      return 'Ranked by repository size from the largest synced projects across every language.';
    case 'lightest':
      return 'Top-starred repositories under 1 MB. Small footprint, big impact.';
    default:
      return 'Ranked by GitHub stars from live repository data. Inspect any repository with one click.';
  }
}

function renderPillarTab(entry: RankingCategory, activeSlug: string): string {
  const isActive = entry.slug === activeSlug;
  const classes = isActive
    ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
    : 'bg-slate-800/80 text-slate-400 border-slate-700/80 hover:text-white hover:bg-slate-700';
  const href = entry.slug === DEFAULT_CATEGORY ? '/explore' : `/explore/${entry.slug}`;

  return `
    <a
      href="${href}"
      data-link
      data-pillar="${entry.slug}"
      class="pillar-tab shrink-0 px-3 py-2 rounded-xl text-xs font-bold border transition-all ${classes}"
      ${isActive ? 'aria-current="page"' : ''}
    >${escapeHtml(entry.label)}</a>
  `;
}

function renderLanguageOption(entry: (typeof LANGUAGE_CATALOG)[number], activeSlug: string): string {
  const isActive = entry.slug === activeSlug;
  const classes = isActive
    ? 'bg-indigo-500/15 text-white border-indigo-500/30'
    : 'text-slate-300 border-transparent hover:bg-slate-800/70 hover:text-white';

  return `
    <a
      href="/explore/${entry.slug}"
      data-link
      data-language="${entry.slug}"
      data-search="${escapeHtml(`${entry.name} ${entry.slug}`.toLowerCase())}"
      class="language-option flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${classes}"
      role="option"
      aria-selected="${isActive}"
    >
      <span class="h-2.5 w-2.5 shrink-0 rounded-full" style="background-color: ${entry.color}"></span>
      <span class="truncate">${escapeHtml(entry.name)}</span>
      ${isActive ? '<span class="ml-auto text-indigo-300">✓</span>' : ''}
    </a>
  `;
}

function renderLanguageChip(entry: (typeof LANGUAGE_CATALOG)[number], activeSlug: string): string {
  const isActive = entry.slug === activeSlug;
  const classes = isActive
    ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
    : 'bg-slate-800/80 text-slate-300 border-slate-700/80 hover:text-white hover:bg-slate-700';

  return `
    <a
      href="/explore/${entry.slug}"
      data-link
      data-language-chip="${entry.slug}"
      class="language-chip inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${classes}"
      ${isActive ? 'aria-current="page"' : ''}
    >
      <span class="h-2 w-2 shrink-0 rounded-full" style="background-color: ${entry.color}"></span>
      ${escapeHtml(entry.name)}
    </a>
  `;
}

export function renderExploreHTML(slug: string = DEFAULT_CATEGORY): string {
  const activeSlug = resolveCategorySlug(slug);
  const meta = getCategoryMeta(activeSlug);
  const activeLanguage = LANGUAGE_CATALOG.find((entry) => entry.slug === activeSlug);
  const languageButtonLabel = activeLanguage
    ? activeLanguage.name
    : `All Languages (${LANGUAGE_CATALOG.length})`;
  const languageButtonClasses = activeLanguage
    ? 'border-indigo-500/60 bg-indigo-500/15 text-white'
    : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700 hover:text-white';
  const languageIndicator = activeLanguage
    ? `<span class="h-2.5 w-2.5 shrink-0 rounded-full" style="background-color: ${activeLanguage.color}"></span>`
    : '<span aria-hidden="true">🌐</span>';

  return `
    <div class="flex flex-col gap-5 sm:gap-7 max-w-full">
      <div class="text-center space-y-2 max-w-2xl mx-auto">
        <h1 class="text-2xl sm:text-4xl font-extrabold tracking-tight bg-gradient-to-r from-white via-indigo-100 to-slate-400 bg-clip-text text-transparent">
          🏆 ${escapeHtml(meta.title)}
        </h1>
        <p class="text-xs sm:text-base text-slate-400">
          ${escapeHtml(getCategoryDescription(activeSlug))}
        </p>
      </div>

      <div class="bg-slate-900/70 border border-slate-800/80 rounded-2xl p-3 sm:p-4 shadow-xl">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div class="flex min-w-0 flex-col gap-1.5">
            <span class="px-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
              Rankings
            </span>
            <div
              id="pillar-tabs"
              class="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]"
              aria-label="Ranking metric"
            >
              ${PILLAR_CATEGORIES.map((entry) => renderPillarTab(entry, activeSlug)).join('')}
            </div>
          </div>

          <div class="flex min-w-0 flex-col gap-1.5 lg:ml-auto lg:items-end">
            <span class="px-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
              Language Filter
            </span>
            <div id="language-menu-wrap" class="relative w-full shrink-0 lg:w-auto">
              <button
                id="language-menu-btn"
                type="button"
                class="inline-flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors lg:w-auto ${languageButtonClasses}"
                aria-haspopup="listbox"
                aria-expanded="false"
                aria-controls="language-menu"
                ${activeLanguage ? 'aria-current="true"' : ''}
              >
                ${languageIndicator}
                <span>${escapeHtml(languageButtonLabel)}</span>
                <span aria-hidden="true" class="text-slate-400">▾</span>
              </button>

            <div
              id="language-menu"
              class="hidden absolute left-0 right-0 top-full z-30 mt-2 w-full max-w-[calc(100vw-1.5rem)] flex-col gap-2 rounded-2xl border border-slate-700 bg-slate-900 p-3 shadow-2xl sm:left-auto sm:right-0 sm:w-96"
            >
              <label class="relative block">
                <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500" aria-hidden="true">🔍</span>
                <input
                  id="language-search-input"
                  type="search"
                  autocomplete="off"
                  placeholder="Search languages..."
                  aria-label="Search languages"
                  class="w-full rounded-xl border border-slate-700 bg-slate-950/80 py-2 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-400/60 focus:outline-none"
                />
              </label>
              <div
                id="language-grid"
                class="grid max-h-72 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2"
                role="listbox"
                aria-label="All languages"
              >
                ${LANGUAGE_CATALOG.map((entry) => renderLanguageOption(entry, activeSlug)).join('')}
              </div>
              <p id="language-empty" class="hidden py-3 text-center text-xs text-slate-500">
                No languages match your search.
              </p>
            </div>
            </div>
          </div>
        </div>
      </div>

      <div class="bg-slate-900/70 border border-slate-800/80 rounded-2xl p-3 sm:p-4 shadow-xl">
        <div class="mb-2 flex items-center justify-between gap-2">
          <span class="px-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
            Switch language
          </span>
          <a href="/explore" data-link class="text-[11px] font-semibold text-indigo-300 hover:text-indigo-200">
            View all rankings
          </a>
        </div>
        <div
          id="language-chips"
          class="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]"
          aria-label="Languages"
        >
          ${LANGUAGE_CATALOG.map((entry) => renderLanguageChip(entry, activeSlug)).join('')}
        </div>
      </div>

      <div class="bg-slate-900/70 border border-slate-800/80 rounded-2xl p-3 sm:p-4 shadow-xl">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
          <label class="relative block flex-1">
            <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500" aria-hidden="true">🔍</span>
            <input
              id="rankings-filter-input"
              type="search"
              autocomplete="off"
              placeholder="Filter repositories in this list..."
              aria-label="Filter repositories in this list"
              class="w-full rounded-xl border border-slate-700 bg-slate-950/70 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-400/60 focus:outline-none sm:text-sm"
            />
          </label>
          <span id="rankings-filter-count" class="text-[11px] font-mono text-slate-500 sm:whitespace-nowrap"></span>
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

        <div class="flex flex-col items-center justify-between gap-3 border-t border-slate-800/80 px-4 py-3 sm:flex-row">
          <span id="rankings-page-label" class="text-[11px] font-mono text-slate-500">Page 1 of 1</span>
          <div class="flex items-center gap-2">
            <button
              id="rankings-prev-btn"
              type="button"
              disabled
              class="rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >← Prev</button>
            <button
              id="rankings-next-btn"
              type="button"
              disabled
              class="rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >Next →</button>
          </div>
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
    return renderEmptyRow(
      'No repositories indexed yet',
      'The rankings for this category are currently being compiled. Check back shortly or try another language.'
    );
  }

  return repos
    .map((repo) => {
      const repoHref = escapeHtml(repo.html_url);
      const inspectHref = `/?repo=${encodeURIComponent(repo.full_name)}`;
      const languageBadge = repo.language
        ? `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-indigo-300 border border-slate-700"><span class="h-1.5 w-1.5 rounded-full" style="background-color: ${getLanguageColor(repo.language)}"></span>${escapeHtml(repo.language)}</span>`
        : '';

      return `
        <tr class="ranking-row odd:bg-slate-900/20 even:bg-slate-900/5 hover:bg-indigo-500/10 transition-colors">
          <td class="px-4 py-3.5 sm:py-4 align-middle">
            <span class="font-mono text-sm font-extrabold text-indigo-400/90">#${repo.rank}</span>
          </td>
          <td class="px-4 py-3.5 sm:py-4 align-middle">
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
          <td class="px-4 py-3.5 sm:py-4 align-middle text-right font-mono text-xs text-slate-300 whitespace-nowrap">
            ⭐ ${formatNumber(repo.stars)}
          </td>
          <td class="px-4 py-3.5 sm:py-4 align-middle text-right font-mono text-xs text-slate-400 whitespace-nowrap">
            🍴 ${formatNumber(repo.forks)}
          </td>
          <td class="px-4 py-3.5 sm:py-4 align-middle text-right">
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

function bindPillarTabs(root: HTMLElement): void {
  root.querySelectorAll<HTMLAnchorElement>('.pillar-tab').forEach((tab) => {
    tab.addEventListener('click', (event) => {
      event.preventDefault();
      const href = tab.getAttribute('href');
      if (href) navigateTo(href);
    });
  });
}

function bindLanguageChips(root: HTMLElement): void {
  root.querySelectorAll<HTMLAnchorElement>('.language-chip').forEach((chip) => {
    chip.addEventListener('click', (event) => {
      event.preventDefault();
      const href = chip.getAttribute('href');
      if (href) navigateTo(href);
    });
  });
}

let cleanupLanguageMenu: (() => void) | null = null;

function bindLanguageMenu(container: HTMLElement): void {
  cleanupLanguageMenu?.();

  const wrap = container.querySelector('#language-menu-wrap') as HTMLElement | null;
  const button = container.querySelector('#language-menu-btn') as HTMLButtonElement | null;
  const menu = container.querySelector('#language-menu') as HTMLElement | null;
  const search = container.querySelector('#language-search-input') as HTMLInputElement | null;
  const grid = container.querySelector('#language-grid') as HTMLElement | null;
  const empty = container.querySelector('#language-empty') as HTMLElement | null;

  if (!wrap || !button || !menu || !search || !grid || !empty) return;

  const options = Array.from(grid.querySelectorAll<HTMLAnchorElement>('.language-option'));

  const openMenu = () => {
    menu.classList.remove('hidden');
    menu.classList.add('flex');
    button.setAttribute('aria-expanded', 'true');
    search.focus();
  };

  const closeMenu = () => {
    menu.classList.add('hidden');
    menu.classList.remove('flex');
    button.setAttribute('aria-expanded', 'false');
  };

  const filterOptions = () => {
    const query = search.value.trim().toLowerCase();
    let visible = 0;

    options.forEach((option) => {
      const matches = !query || (option.dataset.search || '').includes(query);
      option.classList.toggle('hidden', !matches);
      if (matches) visible += 1;
    });

    empty.classList.toggle('hidden', visible > 0);
  };

  button.addEventListener('click', (event) => {
    event.stopPropagation();
    if (menu.classList.contains('hidden')) {
      openMenu();
    } else {
      closeMenu();
    }
  });

  search.addEventListener('input', filterOptions);

  options.forEach((option) => {
    option.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const href = option.getAttribute('href');
      closeMenu();
      if (href) navigateTo(href);
    });
  });

  const onDocumentClick = (event: MouseEvent) => {
    if (!wrap.contains(event.target as Node)) closeMenu();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') closeMenu();
  };

  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onKeyDown);

  cleanupLanguageMenu = () => {
    document.removeEventListener('click', onDocumentClick);
    document.removeEventListener('keydown', onKeyDown);
    cleanupLanguageMenu = null;
  };

  filterOptions();
}

function formatLastUpdated(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

const PAGE_SIZE = 25;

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
  bindPillarTabs(container);
  bindLanguageChips(container);
  bindLanguageMenu(container);

  const tableBody = container.querySelector('#rankings-table-body') as HTMLElement | null;
  const countLabel = container.querySelector('#rankings-count-label') as HTMLElement | null;
  const updatedLabel = container.querySelector('#rankings-updated') as HTMLElement | null;
  const filterInput = container.querySelector('#rankings-filter-input') as HTMLInputElement | null;
  const filterCount = container.querySelector('#rankings-filter-count') as HTMLElement | null;
  const pageLabel = container.querySelector('#rankings-page-label') as HTMLElement | null;
  const prevBtn = container.querySelector('#rankings-prev-btn') as HTMLButtonElement | null;
  const nextBtn = container.querySelector('#rankings-next-btn') as HTMLButtonElement | null;

  if (!tableBody) return;

  tableBody.innerHTML = renderLoadingRow(meta.label);
  if (countLabel) countLabel.textContent = `Loading ${meta.label}…`;
  if (updatedLabel) updatedLabel.textContent = '';
  if (filterCount) filterCount.textContent = '';
  if (pageLabel) pageLabel.textContent = 'Page 1 of 1';
  if (prevBtn) prevBtn.disabled = true;
  if (nextBtn) nextBtn.disabled = true;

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

  const allRepos = data.repos;
  let filteredRepos = [...allRepos];
  let currentPage = 1;

  const renderPage = () => {
    const query = (filterInput?.value || '').trim().toLowerCase();
    const totalPages = Math.max(1, Math.ceil(filteredRepos.length / PAGE_SIZE));
    currentPage = Math.min(Math.max(1, currentPage), totalPages);

    const start = (currentPage - 1) * PAGE_SIZE;
    const pageRepos = filteredRepos.slice(start, start + PAGE_SIZE);

    if (filteredRepos.length === 0) {
      tableBody.innerHTML = query
        ? renderEmptyRow(
            'No repositories match your filter.',
            'Try a different repository name or description.'
          )
        : renderEmptyRow(
            'No repositories indexed yet',
            'The rankings for this category are currently being compiled. Check back shortly or try another language.'
          );
    } else {
      tableBody.innerHTML = renderRankingRows(pageRepos);
      bindInspectButtons(tableBody);
    }

    if (pageLabel) pageLabel.textContent = `Page ${currentPage} of ${totalPages}`;
    if (prevBtn) prevBtn.disabled = currentPage <= 1;
    if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

    if (filterCount) {
      filterCount.textContent =
        filteredRepos.length === allRepos.length
          ? `${allRepos.length} total`
          : `${filteredRepos.length} of ${allRepos.length} match`;
    }

    if (countLabel) {
      if (filteredRepos.length === 0) {
        countLabel.textContent = query ? 'No matching repositories' : 'No repositories available';
      } else if (!query && allRepos.length <= PAGE_SIZE) {
        countLabel.textContent = `Showing ${allRepos.length} ${
          allRepos.length === 1 ? 'repository' : 'repositories'
        }`;
      } else {
        const end = Math.min(start + PAGE_SIZE, filteredRepos.length);
        const filterSuffix =
          filteredRepos.length === allRepos.length
            ? ''
            : ` (filtered from ${allRepos.length})`;
        countLabel.textContent = `Showing ${start + 1}–${end} of ${filteredRepos.length} ${
          filteredRepos.length === 1 ? 'repository' : 'repositories'
        }${filterSuffix}`;
      }
    }
  };

  const applyFilter = () => {
    const query = (filterInput?.value || '').trim().toLowerCase();
    filteredRepos = query
      ? allRepos.filter((repo) => {
          const haystack = `${repo.full_name} ${repo.name} ${repo.description}`.toLowerCase();
          return haystack.includes(query);
        })
      : [...allRepos];
    currentPage = 1;
    renderPage();
  };

  filterInput?.addEventListener('input', applyFilter);
  prevBtn?.addEventListener('click', () => {
    currentPage -= 1;
    renderPage();
  });
  nextBtn?.addEventListener('click', () => {
    currentPage += 1;
    renderPage();
  });

  renderPage();

  if (updatedLabel) {
    const updated = formatLastUpdated(data.lastUpdated);
    updatedLabel.textContent = updated
      ? `Updated ${updated} • Source: GitHub`
      : 'Source: GitHub';
  }
}
