import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  DEFAULT_CATEGORY,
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

    [
      'top-100-stars',
      'top-100-forks',
      'typescript',
      'javascript',
      'python',
      'rust',
      'go',
      'c',
      'cpp',
      'csharp',
      'dart',
      'actionscript',
      'html',
      'css',
      'php',
      'swift',
      'kotlin',
      'ruby',
      'shell',
    ].forEach((slug) => expect(slugs).toContain(slug));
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
  });

  it('renders a chip for every category and marks the active one', () => {
    const container = document.createElement('div');
    container.innerHTML = renderExploreHTML('rust');

    const chips = container.querySelectorAll('.category-chip');
    expect(chips).toHaveLength(RANKING_CATEGORIES.length);

    const active = container.querySelector('[data-category="rust"]');
    expect(active?.getAttribute('aria-current')).toBe('page');
    expect(active?.getAttribute('href')).toBe('/explore/rust');
    expect(container.textContent).toContain('Top 100 Rust Repositories');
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

  it('shows an empty state when the category file cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));

    await initExploreEvents(container, 'actionscript');

    expect(container.querySelectorAll('.ranking-row')).toHaveLength(0);
    expect(container.textContent).toContain('Unable to load ActionScript rankings.');
    expect(container.textContent).toContain('node scripts/sync-rankings.js');
  });
});
