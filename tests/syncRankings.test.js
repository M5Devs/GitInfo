import { describe, it, expect } from 'vitest';
import { CATEGORIES, PLACEHOLDER_CATEGORIES, parseRankingMarkdown, SOURCE_BASE } from '../scripts/sync-rankings.js';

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

  it('registers placeholders for catalog languages missing upstream data', () => {
    const slugs = PLACEHOLDER_CATEGORIES.map((entry) => entry.slug);
    expect(PLACEHOLDER_CATEGORIES).toHaveLength(14);
    expect(slugs).toContain('zig');
    expect(slugs).toContain('nim');
    expect(slugs).toContain('solidity');
    expect(slugs).toContain('makefile');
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
