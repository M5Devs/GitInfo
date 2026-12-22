import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  DEFAULT_CATEGORY,
  PILLAR_CATEGORIES,
  PILLAR_SLUGS,
  RANKING_CATEGORIES,
  resolveCategorySlug,
  getCategoryMeta,
  getRankingsUrl,
  updateDocumentTitle,
  fetchCategoryRankings,
  renderExploreHTML,
  renderRankingRows,
  initExploreEvents,
} from '../src/explore';
import { LANGUAGE_CATALOG } from '../src/utils/languages';

const samplePayload = {
  category: 'actionscript',
  label: 'ActionScript',
  title: 'Top 100 ActionScript Repositories',
  source: 'https://github.com/EvanLi/Github-Ranking/blob/master/Top100/ActionScript.md',
  lastUpdated: '2026-12-01T00:00:00.000Z',
  repos: [
    {
      rank: 1,
      name: 'VVVVVV',
      full_name: 'TerryCavanagh/VVVVVV',
      owner: 'TerryCavanagh',
      avatar_url: 'https://github.com/TerryCavanagh.png?size=80',
      html_url: 'https://github.com/TerryCavanagh/VVVVVV',
      stars: 8063,
      forks: 608,
      language: 'ActionScript',
      description: 'The source code to VVVVVV!',
    },
    {
      rank: 2,
      name: 'flashlib',
      full_name: 'flashlib/flashlib',
      owner: 'flashlib',
      avatar_url: 'https://github.com/flashlib.png?size=80',
      html_url: 'https://github.com/flashlib/flashlib',
      stars: 1200,
      forks: 90,
      language: 'ActionScript',
      description: 'A tiny <b>library</b> & toolkit',
    },
  ],
};

function mockFetchSuccess(payload: unknown = samplePayload) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => payload });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Explore Rankings Engine - Categories', () => {
  it('registers every required category with a unique slug', () => {
    const slugs = RANKING_CATEGORIES.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(RANKING_CATEGORIES).toHaveLength(4 + LANGUAGE_CATALOG.length);
    expect(LANGUAGE_CATALOG.length).toBeGreaterThanOrEqual(40);

    [
      'top-100-stars',
      'top-100-forks',
      'heaviest',
      'lightest',
      'typescript',
      'javascript',
      'python',
      'rust',
      'go',
      'c',
      'cpp',
      'csharp',
      'zig',
      'nim',
      'dart',
      'swift',
      'kotlin',
      'java',
      'php',
      'ruby',
      'lua',
      'shell',
      'html',
      'css',
      'solidity',
      'nix',
      'assembly',
      'actionscript',
      'haskell',
      'elixir',
      'clojure',
      'scala',
      'julia',
      'r',
      'matlab',
      'perl',
      'groovy',
      'coffeescript',
      'vim-script',
      'tex',
    ].forEach((slug) => expect(slugs).toContain(slug));
  });

  it('keeps four metric pillars separate from the language catalog', () => {
    expect(PILLAR_SLUGS).toEqual([
      DEFAULT_CATEGORY,
      'top-100-forks',
      'heaviest',
      'lightest',
    ]);
    expect(PILLAR_CATEGORIES.map((entry) => entry.label)).toEqual([
      '⭐ Most Starred',
      '🍴 Most Forked',
      '🕳️ Heaviest Titans',
      '🪶 Featherweight',
    ]);
    expect(LANGUAGE_CATALOG.some((entry) => entry.name === 'Zig')).toBe(true);
    expect(LANGUAGE_CATALOG.some((entry) => entry.name === 'Vim-script')).toBe(true);
    expect(LANGUAGE_CATALOG.some((entry) => entry.name === 'TeX')).toBe(true);
  });

  it('defaults to the top-100-stars category', () => {
    expect(DEFAULT_CATEGORY).toBe('top-100-stars');
    expect(resolveCategorySlug()).toBe(DEFAULT_CATEGORY);
    expect(resolveCategorySlug('')).toBe(DEFAULT_CATEGORY);
    expect(resolveCategorySlug('ActionScript')).toBe('actionscript');
  });

  it('builds human friendly titles for known and unknown categories', () => {
    expect(getCategoryMeta('actionscript').title).toBe('Top 100 ActionScript Repositories');
    expect(getCategoryMeta('cpp').title).toBe('Top 100 C++ Repositories');
    expect(getCategoryMeta('top-100-forks').title).toBe('Top 100 Forked Repositories');
    expect(getCategoryMeta('heaviest').title).toBe('Top 100 Heaviest Repositories');
    expect(getCategoryMeta('lightest').title).toBe('Top 100 Featherweight Repositories');
    expect(getCategoryMeta('elm').title).toBe('Top 100 Elm Repositories');
  });

  it('points each category at its own JSON file', () => {
    expect(getRankingsUrl('TypeScript')).toContain('/data/rankings/typescript.json');
    expect(getRankingsUrl('top-100-forks')).toContain('/data/rankings/top-100-forks.json');
  });
});

describe('Explore Rankings Engine - Data loading', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches only the requested category file', async () => {
    const fetchMock = mockFetchSuccess();

    const data = await fetchCategoryRankings('actionscript');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/data/rankings/actionscript.json');
    expect(data?.repos).toHaveLength(2);
    expect(data?.repos[0].full_name).toBe('TerryCavanagh/VVVVVV');
    expect(data?.repos[0].stars).toBe(8063);
    expect(data?.label).toBe('ActionScript');
  });

  it('normalizes legacy GitHub API shaped repositories', async () => {
    mockFetchSuccess({
      repos: [
        {
          name: 'react',
          full_name: 'facebook/react',
          owner: { login: 'facebook', avatar_url: 'https://example.com/facebook.png' },
          html_url: 'https://github.com/facebook/react',
          description: 'UI library',
          stargazers_count: 232000,
          forks_count: 46800,
          language: 'JavaScript',
        },
      ],
    });

    const data = await fetchCategoryRankings('javascript');
    expect(data?.repos[0]).toMatchObject({
      rank: 1,
      owner: 'facebook',
      avatar_url: 'https://example.com/facebook.png',
      stars: 232000,
      forks: 46800,
    });
  });

  it('returns a graceful empty payload when a catalog file is missing or rewritten', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    const missing = await fetchCategoryRankings('zig');
    expect(missing?.repos).toEqual([]);
    expect(missing?.label).toBe('Zig');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => {
          throw new SyntaxError('Unexpected token <');
        },
      }),
    );
    const rewritten = await fetchCategoryRankings('zig');
    expect(rewritten?.repos).toEqual([]);
    expect(rewritten?.label).toBe('Zig');

    const heaviest = await fetchCategoryRankings('heaviest');
    expect(heaviest?.repos).toEqual([]);
    expect(heaviest?.label).toBe('🕳️ Heaviest Titans');
  });

  it('returns null when the category file is missing or the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    expect(await fetchCategoryRankings('missing')).toBeNull();

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    expect(await fetchCategoryRankings('rust')).toBeNull();
  });
});

describe('Explore Rankings Engine - Rendering', () => {
  beforeEach(() => {
    document.title = 'GitInfo — Repository Size & Metrics Inspector';
  });

  it('updates the document title per category', () => {
    updateDocumentTitle('actionscript');
    expect(document.title).toBe('Top 100 ActionScript Repositories — GitInfo');

    updateDocumentTitle('top-100-forks');
    expect(document.title).toBe('Top 100 Forked Repositories — GitInfo');

    updateDocumentTitle('zig');
    expect(document.title).toBe('Top 100 Zig Repositories — GitInfo');

    updateDocumentTitle('heaviest');
    expect(document.title).toBe('Top 100 Heaviest Repositories — GitInfo');

    updateDocumentTitle('lightest');
    expect(document.title).toBe('Top 100 Featherweight Repositories — GitInfo');
  });

  it('renders four pillar tabs plus a searchable language selector', () => {
    const container = document.createElement('div');
    container.innerHTML = renderExploreHTML('rust');

    const tabs = container.querySelectorAll('.pillar-tab');
    expect(tabs).toHaveLength(PILLAR_CATEGORIES.length);
    expect(container.querySelector('[data-pillar="top-100-stars"]')?.getAttribute('href')).toBe(
      '/explore',
    );
    expect(container.querySelector('[data-pillar="top-100-forks"]')?.getAttribute('href')).toBe(
      '/explore/top-100-forks',
    );
    expect(container.querySelector('[data-pillar="heaviest"]')?.getAttribute('href')).toBe(
      '/explore/heaviest',
    );
    expect(container.querySelector('[data-pillar="lightest"]')?.getAttribute('href')).toBe(
      '/explore/lightest',
    );
    expect(container.textContent).toContain('⭐ Most Starred');
    expect(container.textContent).toContain('🍴 Most Forked');
    expect(container.textContent).toContain('🕳️ Heaviest Titans');
    expect(container.textContent).toContain('🪶 Featherweight');

    const options = container.querySelectorAll('.language-option');
    expect(options).toHaveLength(LANGUAGE_CATALOG.length);

    const chips = container.querySelectorAll('.language-chip');
    expect(chips).toHaveLength(LANGUAGE_CATALOG.length);
    expect(container.querySelector('[data-language-chip="rust"]')?.getAttribute('aria-current')).toBe(
      'page',
    );

    expect(container.querySelector('#language-menu-btn')?.textContent).toContain('Rust');
    expect(container.querySelector('#language-menu-btn')?.getAttribute('aria-current')).toBe(
      'true',
    );
    expect(container.querySelector('#language-search-input')).not.toBeNull();
    expect(container.querySelector('[data-language="zig"]')).not.toBeNull();
    expect(container.textContent).toContain('Top 100 Rust Repositories');
  });

  it('marks a pillar active and resets the language selector to all languages', () => {
    const container = document.createElement('div');
    container.innerHTML = renderExploreHTML('heaviest');

    expect(container.querySelector('[data-pillar="heaviest"]')?.getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      container.querySelector('#language-menu-btn')?.textContent,
    ).toContain(`All Languages (${LANGUAGE_CATALOG.length})`);
    expect(container.querySelector('#language-menu-btn')?.getAttribute('aria-current')).toBeNull();
    expect(container.textContent).toContain('Top 100 Heaviest Repositories');
  });

  it('renders the ranking table columns and loading spinner', () => {
    const container = document.createElement('div');
    container.innerHTML = renderExploreHTML(DEFAULT_CATEGORY);

    const headers = Array.from(container.querySelectorAll('th')).map((th) =>
      th.textContent?.trim(),
    );
    expect(headers).toEqual(['Rank', 'Repository', 'Stars', 'Forks', 'Inspect']);
    expect(container.querySelector('.rankings-spinner')).not.toBeNull();
  });

  it('renders rows with rank, avatar, stars, forks and inspect link', () => {
    const html = renderRankingRows(samplePayload.repos);
    const container = document.createElement('div');
    container.innerHTML = `<table><tbody>${html}</tbody></table>`;

    const rows = container.querySelectorAll('.ranking-row');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('#1');
    expect(rows[0].textContent).toContain('TerryCavanagh/VVVVVV');
    expect(rows[0].querySelector('img')?.getAttribute('src')).toContain('TerryCavanagh.png');
    expect(rows[0].textContent).toContain('8,063');

    const inspect = rows[0].querySelector('.inspect-repo-btn') as HTMLAnchorElement;
    expect(inspect.getAttribute('href')).toBe('/?repo=TerryCavanagh%2FVVVVVV');
  });

  it('escapes untrusted repository descriptions', () => {
    const html = renderRankingRows(samplePayload.repos);
    expect(html).toContain('&lt;b&gt;library&lt;/b&gt; &amp; toolkit');
    expect(html).not.toContain('<b>library</b>');
  });
});

describe('Explore Rankings Engine - Interaction', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    container.innerHTML = renderExploreHTML('actionscript');
    window.history.replaceState({}, '', '/explore/actionscript');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads the category data and renders the ranking table', async () => {
    mockFetchSuccess();

    await initExploreEvents(container, 'actionscript');

    const rows = container.querySelectorAll('.ranking-row');
    expect(rows).toHaveLength(2);
    expect(container.querySelector('#rankings-count-label')?.textContent).toContain(
      'Showing 2 repositories',
    );
    expect(container.textContent).toContain('TerryCavanagh/VVVVVV');
    expect(document.title).toBe('Top 100 ActionScript Repositories — GitInfo');
  });

  it('navigates to the inspector when Inspect is clicked', async () => {
    mockFetchSuccess();
    await initExploreEvents(container, 'actionscript');

    const inspect = container.querySelector('.inspect-repo-btn') as HTMLAnchorElement;
    inspect.click();

    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('?repo=TerryCavanagh%2FVVVVVV');
  });

  it('paginates 25 repositories per page without reloading', async () => {
    const manyRepos = Array.from({ length: 60 }, (_, index) => ({
      ...samplePayload.repos[0],
      rank: index + 1,
      name: `repo-${index + 1}`,
      full_name: `owner/repo-${index + 1}`,
      description: `Repository number ${index + 1}`,
    }));
    mockFetchSuccess({ ...samplePayload, repos: manyRepos });

    await initExploreEvents(container, 'actionscript');

    expect(container.querySelectorAll('.ranking-row')).toHaveLength(25);
    expect(container.querySelector('#rankings-page-label')?.textContent).toBe('Page 1 of 3');
    expect(container.querySelector('#rankings-count-label')?.textContent).toContain(
      'Showing 1–25 of 60 repositories',
    );

    (container.querySelector('#rankings-next-btn') as HTMLButtonElement).click();
    expect(container.querySelector('#rankings-page-label')?.textContent).toBe('Page 2 of 3');
    expect(container.querySelector('.ranking-row')?.textContent).toContain('#26');

    (container.querySelector('#rankings-next-btn') as HTMLButtonElement).click();
    expect(container.querySelector('#rankings-page-label')?.textContent).toBe('Page 3 of 3');
    expect(container.querySelectorAll('.ranking-row')).toHaveLength(10);

    (container.querySelector('#rankings-prev-btn') as HTMLButtonElement).click();
    expect(container.querySelector('#rankings-page-label')?.textContent).toBe('Page 2 of 3');
    expect(window.location.pathname).toBe('/explore/actionscript');
  });

  it('filters repositories live by name or description', async () => {
    mockFetchSuccess();
    await initExploreEvents(container, 'actionscript');

    const filter = container.querySelector('#rankings-filter-input') as HTMLInputElement;
    filter.value = 'flashlib';
    filter.dispatchEvent(new Event('input'));

    expect(container.querySelectorAll('.ranking-row')).toHaveLength(1);
    expect(container.textContent).toContain('flashlib/flashlib');
    expect(container.querySelector('#rankings-page-label')?.textContent).toBe('Page 1 of 1');
    expect(container.querySelector('#rankings-count-label')?.textContent).toContain(
      'filtered from 2',
    );

    filter.value = 'no-such-repo';
    filter.dispatchEvent(new Event('input'));
    expect(container.querySelectorAll('.ranking-row')).toHaveLength(0);
    expect(container.textContent).toContain('No repositories match your filter.');
  });

  it('switches categories from the horizontal language chips', async () => {
    mockFetchSuccess();
    await initExploreEvents(container, 'actionscript');

    const chip = container.querySelector('[data-language-chip="rust"]') as HTMLAnchorElement;
    chip.click();

    expect(window.location.pathname).toBe('/explore/rust');
  });

  it('opens, searches, and navigates the all-languages menu', async () => {
    mockFetchSuccess();
    await initExploreEvents(container, 'actionscript');

    const button = container.querySelector('#language-menu-btn') as HTMLButtonElement;
    const menu = container.querySelector('#language-menu') as HTMLElement;
    const search = container.querySelector('#language-search-input') as HTMLInputElement;

    expect(menu.classList.contains('hidden')).toBe(true);
    button.click();
    expect(menu.classList.contains('hidden')).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('true');

    search.value = 'zig';
    search.dispatchEvent(new Event('input'));
    const visibleOptions = Array.from(
      container.querySelectorAll<HTMLAnchorElement>('.language-option'),
    ).filter((option) => !option.classList.contains('hidden'));
    expect(visibleOptions).toHaveLength(1);
    expect(visibleOptions[0].dataset.language).toBe('zig');

    visibleOptions[0].click();
    expect(window.location.pathname).toBe('/explore/zig');
  });

  it('shows an empty state when an unknown category file cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    container.innerHTML = renderExploreHTML('elm');
    window.history.replaceState({}, '', '/explore/elm');

    await initExploreEvents(container, 'elm');

    expect(container.querySelectorAll('.ranking-row')).toHaveLength(0);
    expect(container.textContent).toContain('Unable to load Elm rankings.');
    expect(container.textContent).toContain('node scripts/sync-rankings.js');
  });

  it('shows a clean empty state for catalog languages without data yet', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));

    await initExploreEvents(container, 'actionscript');

    expect(container.querySelectorAll('.ranking-row')).toHaveLength(0);
    expect(container.textContent).toContain('No repositories indexed yet');
    expect(container.textContent).toContain(
      'The rankings for this category are currently being compiled. Check back shortly or try another language.',
    );
    expect(container.textContent).not.toContain('EvanLi');
    expect(container.querySelector('#rankings-page-label')?.textContent).toBe('Page 1 of 1');
  });
});
