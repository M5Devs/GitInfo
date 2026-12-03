import { describe, it, expect, vi } from 'vitest';
import {
  CATEGORIES,
  DERIVED_CATEGORIES,
  GITHUB_SEARCH_CATEGORIES,
  PLACEHOLDER_CATEGORIES,
  buildHeaviestRepos,
  buildLightestRepos,
  fetchGitHubSearch,
  formatSizeTier,
  mapGitHubSearchItems,
  parseRankingMarkdown,
  SOURCE_BASE,
} from '../scripts/sync-rankings.js';

const SAMPLE = `[Github Ranking](../README.md)
==========

## Top 100 Stars in ActionScript

| Ranking | Project Name | Stars | Forks | Language | Open Issues | Description | Last Commit |
| ------- | ------------ | ----- | ----- | -------- | ----------- | ----------- | ----------- |
| 1 | [VVVVVV](https://github.com/TerryCavanagh/VVVVVV) | 8,063 | 608 | ActionScript | 29 | The source code to VVVVVV! | 2026-11-29T20:09:05Z |
| 2 | [flashlib](https://github.com/flashlib/flashlib) | 1200 | 90 | None | 3 | A pipe \\| inside the description | 2026-11-29T20:09:05Z |
`;

const category = {
  slug: 'actionscript',
  file: 'ActionScript.md',
  label: 'ActionScript',
  title: 'Top 100 ActionScript Repositories',
};

describe('sync-rankings parser', () => {
  it('registers the full modular category set', () => {
    const slugs = CATEGORIES.map((entry) => entry.slug);
    expect(CATEGORIES).toHaveLength(35);
    expect(slugs).toContain('top-100-stars');
    expect(slugs).toContain('top-100-forks');
    expect(slugs).toContain('actionscript');
    expect(slugs).toContain('csharp');
    expect(slugs).toContain('java');
    expect(slugs).toContain('vim-script');
    expect(slugs).toContain('tex');
    expect(slugs).toContain('objective-c');
    expect(slugs).toContain('powershell');
    expect(SOURCE_BASE).toContain('EvanLi/Github-Ranking');
  });

  it('registers GitHub Search fallbacks for catalog languages missing upstream data', () => {
    const slugs = GITHUB_SEARCH_CATEGORIES.map((entry) => entry.slug);
    expect(PLACEHOLDER_CATEGORIES).toBe(GITHUB_SEARCH_CATEGORIES);
    expect(GITHUB_SEARCH_CATEGORIES).toHaveLength(14);
    expect(slugs).toContain('zig');
    expect(slugs).toContain('nim');
    expect(slugs).toContain('solidity');
    expect(slugs).toContain('makefile');
    expect(GITHUB_SEARCH_CATEGORIES.find((entry) => entry.slug === 'fsharp')?.query).toBe('F#');
  });

  it('formats repository size and weight tiers for GitHub Search results', () => {
    expect(formatSizeTier(0)).toEqual({ formattedString: '0 KB', weightTier: 'feather' });
    expect(formatSizeTier(512)).toEqual({ formattedString: '512 KB', weightTier: 'feather' });
    expect(formatSizeTier(2048)).toEqual({ formattedString: '2.00 MB', weightTier: 'light' });
    expect(formatSizeTier(20480)).toEqual({ formattedString: '20.00 MB', weightTier: 'medium' });
    expect(formatSizeTier(1048576)).toEqual({ formattedString: '1.00 GB', weightTier: 'titan' });
  });

  it('maps GitHub Search items into the GitInfo ranking structure', () => {
    const repos = mapGitHubSearchItems(
      [
        {
          name: 'zig',
          full_name: 'ziglang/zig',
          owner: { login: 'ziglang', avatar_url: 'https://github.com/ziglang.png' },
          html_url: 'https://github.com/ziglang/zig',
          stargazers_count: 12345,
          forks_count: 678,
          language: 'Zig',
          description: 'General-purpose programming language',
          size: 2048,
        },
      ],
      { slug: 'zig', label: 'Zig', title: 'Top 100 Zig Repositories' },
    );

    expect(repos[0]).toMatchObject({
      rank: 1,
      name: 'zig',
      full_name: 'ziglang/zig',
      owner: 'ziglang',
      stars: 12345,
      forks: 678,
      language: 'Zig',
      description: 'General-purpose programming language',
      sizeFormatted: '2.00 MB',
      weightTier: 'light',
    });
  });

  it('builds heaviest and lightest derived rankings', () => {
    const repos = [
      { full_name: 'big/one', stars: 10, size: 500000 },
      { full_name: 'small/one', stars: 900, size: 200 },
      { full_name: 'big/one', stars: 10, size: 500000 },
      { full_name: 'tiny/one', stars: 500, size: 900 },
      { full_name: 'unknown/one', stars: 1000, size: 0 },
      { full_name: 'huge/one', stars: 5, size: 900000 },
    ];

    const heaviest = buildHeaviestRepos(repos);
    expect(heaviest.map((repo) => repo.full_name)).toEqual([
      'huge/one',
      'big/one',
      'tiny/one',
      'small/one',
    ]);
    expect(heaviest[0].rank).toBe(1);
    expect(heaviest[1].rank).toBe(2);

    const lightest = buildLightestRepos(repos);
    expect(lightest.map((repo) => repo.full_name)).toEqual(['small/one', 'tiny/one']);
    expect(lightest[0].stars).toBe(900);
    expect(DERIVED_CATEGORIES.heaviest.slug).toBe('heaviest');
    expect(DERIVED_CATEGORIES.lightest.slug).toBe('lightest');
  });

  it('queries GitHub Search with a token and the language qualifier', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            name: 'zig',
            full_name: 'ziglang/zig',
            owner: { login: 'ziglang' },
            stargazers_count: 12345,
            forks_count: 678,
            language: 'Zig',
            description: 'General-purpose programming language',
            size: 2048,
          },
        ],
      }),
    });
    const category = GITHUB_SEARCH_CATEGORIES.find((entry) => entry.slug === 'zig');

    const repos = await fetchGitHubSearch(category, { token: 'test-token', fetchImpl });

    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toContain('q=language%3AZig');
    expect(url).toContain('sort=stars');
    expect(url).toContain('order=desc');
    expect(url).toContain('per_page=100');
    expect(options.headers.Authorization).toBe('Bearer test-token');
    expect(repos[0].full_name).toBe('ziglang/zig');
  });

  it('parses rank, repo, stars, forks, language and description', () => {
    const repos = parseRankingMarkdown(SAMPLE, category);

    expect(repos).toHaveLength(2);
    expect(repos[0]).toMatchObject({
      rank: 1,
      name: 'VVVVVV',
      full_name: 'TerryCavanagh/VVVVVV',
      owner: 'TerryCavanagh',
      html_url: 'https://github.com/TerryCavanagh/VVVVVV',
      stars: 8063,
      forks: 608,
      language: 'ActionScript',
      description: 'The source code to VVVVVV!',
    });
    expect(repos[0].avatar_url).toBe('https://github.com/TerryCavanagh.png?size=80');
  });

  it('normalizes missing languages and keeps escaped pipes in descriptions', () => {
    const repos = parseRankingMarkdown(SAMPLE, category);

    expect(repos[1].language).toBeNull();
    expect(repos[1].description).toBe('A pipe | inside the description');
  });

  it('skips headers, separators and malformed rows', () => {
    const markdown = `${SAMPLE}
| not a rank | [x](https://github.com/a/b) | 1 | 2 | C | 0 | nope | 2026-01-01T00:00:00Z |
| 3 | no link here | 1 | 2 | C | 0 | nope | 2026-01-01T00:00:00Z |
`;

    expect(parseRankingMarkdown(markdown, category)).toHaveLength(2);
  });

  it('throws when no repositories can be parsed', () => {
    expect(() => parseRankingMarkdown('# empty', category)).toThrow(/No repositories parsed/);
  });
});
