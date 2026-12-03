#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SOURCE_BASE =
  'https://raw.githubusercontent.com/EvanLi/Github-Ranking/master/Top100';

const language = (slug, file, label) => ({
  slug,
  file,
  label,
  title: `Top 100 ${label} Repositories`,
});

export const CATEGORIES = [
  {
    slug: 'top-100-stars',
    file: 'Top-100-stars.md',
    label: 'Top 100 Stars',
    title: 'Top 100 Starred Repositories',
  },
  {
    slug: 'top-100-forks',
    file: 'Top-100-forks.md',
    label: 'Top 100 Forks',
    title: 'Top 100 Forked Repositories',
  },
  language('typescript', 'TypeScript.md', 'TypeScript'),
  language('javascript', 'JavaScript.md', 'JavaScript'),
  language('python', 'Python.md', 'Python'),
  language('rust', 'Rust.md', 'Rust'),
  language('go', 'Go.md', 'Go'),
  language('c', 'C.md', 'C'),
  language('cpp', 'CPP.md', 'C++'),
  language('csharp', 'CSharp.md', 'C#'),
  language('dart', 'Dart.md', 'Dart'),
  language('actionscript', 'ActionScript.md', 'ActionScript'),
  language('html', 'HTML.md', 'HTML'),
  language('css', 'CSS.md', 'CSS'),
  language('php', 'PHP.md', 'PHP'),
  language('swift', 'Swift.md', 'Swift'),
  language('kotlin', 'Kotlin.md', 'Kotlin'),
  language('ruby', 'Ruby.md', 'Ruby'),
  language('shell', 'Shell.md', 'Shell'),
  language('java', 'Java.md', 'Java'),
  language('lua', 'Lua.md', 'Lua'),
  language('haskell', 'Haskell.md', 'Haskell'),
  language('elixir', 'Elixir.md', 'Elixir'),
  language('clojure', 'Clojure.md', 'Clojure'),
  language('scala', 'Scala.md', 'Scala'),
  language('julia', 'Julia.md', 'Julia'),
  language('r', 'R.md', 'R'),
  language('matlab', 'MATLAB.md', 'MATLAB'),
  language('perl', 'Perl.md', 'Perl'),
  language('groovy', 'Groovy.md', 'Groovy'),
  language('coffeescript', 'CoffeeScript.md', 'CoffeeScript'),
  language('vim-script', 'Vim-script.md', 'Vim-script'),
  language('tex', 'TeX.md', 'TeX'),
  language('objective-c', 'Objective-C.md', 'Objective-C'),
  language('powershell', 'PowerShell.md', 'PowerShell'),
];

// Languages in GitInfo's catalog that upstream Markdown files do not cover.
// These are populated from the GitHub Search API instead of a placeholder.
const searchCategory = (slug, label, query = label) => ({
  slug,
  label,
  query,
  title: `Top 100 ${label} Repositories`,
});

export const GITHUB_SEARCH_CATEGORIES = [
  searchCategory('zig', 'Zig'),
  searchCategory('nim', 'Nim'),
  searchCategory('solidity', 'Solidity'),
  searchCategory('nix', 'Nix'),
  searchCategory('assembly', 'Assembly'),
  searchCategory('vue', 'Vue'),
  searchCategory('svelte', 'Svelte'),
  searchCategory('erlang', 'Erlang'),
  searchCategory('fsharp', 'F#'),
  searchCategory('ocaml', 'OCaml'),
  searchCategory('crystal', 'Crystal'),
  searchCategory('fortran', 'Fortran'),
  searchCategory('dockerfile', 'Dockerfile'),
  searchCategory('makefile', 'Makefile'),
];

export const PLACEHOLDER_CATEGORIES = GITHUB_SEARCH_CATEGORIES;

export const DERIVED_CATEGORIES = {
  heaviest: {
    slug: 'heaviest',
    label: 'Heaviest Titans',
    title: 'Top 100 Heaviest Repositories',
  },
  lightest: {
    slug: 'lightest',
    label: 'Featherweight',
    title: 'Top 100 Featherweight Repositories',
  },
};

const SIZE_ENRICHED_SLUGS = new Set(['top-100-stars', 'top-100-forks']);
const SIZE_ENRICH_CONCURRENCY = 8;

const PROJECT_LINK_RE =
  /\[[^\]]*\]\((https?:\/\/github\.com\/([^/\s)]+)\/([^/\s)#?]+))/;

const PIPE_PLACEHOLDER = '\u0000';

function splitTableRow(line) {
  const normalized = line
    .replace(/\\\|/g, PIPE_PLACEHOLDER)
    .replace(/^\|/, '')
    .replace(/\|$/, '');
  return normalized
    .split('|')
    .map((cell) => cell.replaceAll(PIPE_PLACEHOLDER, '|').trim());
}

function parseCount(value) {
  const parsed = Number.parseInt(String(value).replace(/[^0-9-]/g, ''), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeLanguage(value) {
  const trimmed = (value || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'none') return null;
  return trimmed;
}

export function formatSizeTier(sizeInKB) {
  const safeSize = Number.isFinite(sizeInKB) && sizeInKB > 0 ? sizeInKB : 0;
  let formattedString;

  if (safeSize < 1024) {
    formattedString = `${Math.round(safeSize)} KB`;
  } else if (safeSize < 1048576) {
    formattedString = `${(safeSize / 1024).toFixed(2)} MB`;
  } else {
    formattedString = `${(safeSize / 1048576).toFixed(2)} GB`;
  }

  let weightTier;
  if (safeSize < 1024) {
    weightTier = 'feather';
  } else if (safeSize < 20480) {
    weightTier = 'light';
  } else if (safeSize < 102400) {
    weightTier = 'medium';
  } else if (safeSize < 1048576) {
    weightTier = 'heavy';
  } else if (safeSize < 10485760) {
    weightTier = 'titan';
  } else {
    weightTier = 'blackHole';
  }

  return { formattedString, weightTier };
}

export function mapGitHubSearchItems(items, category) {
  return items.map((item, index) => {
    const owner = item.owner?.login || String(item.full_name || '').split('/')[0] || 'unknown';
    const repoName = item.name || String(item.full_name || '').split('/')[1] || 'repository';
    const formatted = formatSizeTier(Number(item.size || 0));

    return {
      rank: index + 1,
      name: repoName,
      full_name: item.full_name || `${owner}/${repoName}`,
      owner,
      avatar_url: item.owner?.avatar_url || `https://github.com/${owner}.png?size=80`,
      html_url: item.html_url || `https://github.com/${owner}/${repoName}`,
      stars: Number(item.stargazers_count || 0),
      forks: Number(item.forks_count || 0),
      language: item.language || category.label,
      description: item.description || '',
      size: Number(item.size || 0),
      sizeFormatted: formatted.formattedString,
      weightTier: formatted.weightTier,
    };
  });
}

function getGitHubToken() {
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchGitHubSearch(category, { token = getGitHubToken(), fetchImpl = fetch } = {}) {
  const query = category.query || category.label;
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(
    `language:${query}`,
  )}&sort=stars&order=desc&per_page=100`;
  const headers = {
    'User-Agent': 'GitInfo-Rankings-Bot',
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetchImpl(url, { headers });

    if (response.ok) {
      const data = await response.json();
      const items = Array.isArray(data.items) ? data.items : [];
      if (!items.length) {
        throw new Error(`No repositories returned for language:${query}`);
      }
      return mapGitHubSearchItems(items, category);
    }

    if ((response.status === 403 || response.status === 429) && attempt === 0) {
      const resetAt = Number(response.headers.get('x-ratelimit-reset') || 0) * 1000;
      const waitMs = Math.min(60000, Math.max(1000, resetAt - Date.now() + 1000));
      console.warn(`Rate limited for ${category.slug}; retrying in ${Math.round(waitMs / 1000)}s`);
      await sleep(waitMs);
      continue;
    }

    throw new Error(`${response.status} ${response.statusText} (${url})`);
  }

  throw new Error(`GitHub Search API failed for ${category.slug}`);
}

export async function enrichRepoSizes(
  repos,
  { token = getGitHubToken(), fetchImpl = fetch, concurrency = SIZE_ENRICH_CONCURRENCY } = {},
) {
  if (!token || repos.length === 0) return repos;

  const enriched = repos.map((repo) => ({ ...repo }));
  let cursor = 0;

  const worker = async () => {
    while (cursor < enriched.length) {
      const repo = enriched[cursor];
      cursor += 1;
      if (!repo.full_name || Number(repo.size || 0) > 0) continue;

      try {
        const response = await fetchImpl(`https://api.github.com/repos/${repo.full_name}`, {
          headers: {
            'User-Agent': 'GitInfo-Rankings-Bot',
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            Authorization: `Bearer ${token}`,
          },
        });
        if (!response.ok) continue;

        const data = await response.json();
        const size = Number(data.size || 0);
        if (size > 0) {
          const formatted = formatSizeTier(size);
          repo.size = size;
          repo.sizeFormatted = formatted.formattedString;
          repo.weightTier = formatted.weightTier;
        }
      } catch {
        // Size enrichment is best-effort; derived rankings still use known sizes.
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, enriched.length) }, () => worker()),
  );

  return enriched;
}

function dedupeRepos(repos) {
  const byName = new Map();
  for (const repo of repos) {
    if (!repo?.full_name) continue;
    const existing = byName.get(repo.full_name);
    if (!existing || Number(repo.size || 0) > Number(existing.size || 0)) {
      byName.set(repo.full_name, repo);
    }
  }
  return Array.from(byName.values());
}

export function buildHeaviestRepos(repos, limit = 100) {
  return dedupeRepos(repos)
    .filter((repo) => Number(repo.size || 0) > 0)
    .sort(
      (a, b) =>
        Number(b.size || 0) - Number(a.size || 0) ||
        Number(b.stars || 0) - Number(a.stars || 0),
    )
    .slice(0, limit)
    .map((repo, index) => ({ ...repo, rank: index + 1 }));
}

export function buildLightestRepos(repos, limit = 100) {
  return dedupeRepos(repos)
    .filter((repo) => {
      const size = Number(repo.size || 0);
      return size > 0 && size < 1024;
    })
    .sort((a, b) => Number(b.stars || 0) - Number(a.stars || 0))
    .slice(0, limit)
    .map((repo, index) => ({ ...repo, rank: index + 1 }));
}

/**
 * Parse an EvanLi Github-Ranking markdown table into repository records.
 *
 * Table columns: Ranking | Project Name | Stars | Forks | Language |
 * Open Issues | Description | Last Commit
 */
export function parseRankingMarkdown(markdown, category) {
  const repos = [];

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('|')) continue;

    const cells = splitTableRow(line);
    if (cells.length < 7) continue;

    const rank = Number.parseInt(cells[0], 10);
    if (!Number.isFinite(rank)) continue;

    const link = PROJECT_LINK_RE.exec(cells[1]);
    if (!link) continue;

    const [, htmlUrl, owner, repoWithSuffix] = link;
    const repo = repoWithSuffix.replace(/\.git$/, '');

    repos.push({
      rank,
      name: repo,
      full_name: `${owner}/${repo}`,
      owner,
      avatar_url: `https://github.com/${owner}.png?size=80`,
      html_url: htmlUrl,
      stars: parseCount(cells[2]),
      forks: parseCount(cells[3]),
      language: normalizeLanguage(cells[4]),
      description: cells.slice(6, -1).join(' | ').trim(),
      size: 0,
    });
  }

  if (!repos.length) {
    throw new Error(`No repositories parsed for ${category.slug}`);
  }

  return repos;
}

export async function syncCategory(category, outputDir) {
  const url = `${SOURCE_BASE}/${category.file}`;
  const response = await fetch(url, {
    headers: { 'User-Agent': 'GitInfo-Rankings-Bot' },
  });

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText} (${url})`);
  }

  const repos = parseRankingMarkdown(await response.text(), category);
  const payload = {
    category: category.slug,
    label: category.label,
    title: category.title,
    source: `https://github.com/EvanLi/Github-Ranking/blob/master/Top100/${category.file}`,
    lastUpdated: new Date().toISOString(),
    repos,
  };

  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(
    path.join(outputDir, `${category.slug}.json`),
    `${JSON.stringify(payload, null, 2)}\n`,
    'utf-8',
  );

  return payload;
}

export async function syncGitHubCategory(category, outputDir, options = {}) {
  const repos = await fetchGitHubSearch(category, options);
  const payload = {
    category: category.slug,
    label: category.label,
    title: category.title,
    source: `https://api.github.com/search/repositories?q=${encodeURIComponent(
      `language:${category.query || category.label}`,
    )}&sort=stars&order=desc&per_page=100`,
    lastUpdated: new Date().toISOString(),
    repos,
  };

  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(
    path.join(outputDir, `${category.slug}.json`),
    `${JSON.stringify(payload, null, 2)}\n`,
    'utf-8',
  );

  return payload;
}

export async function enrichCategoryPayload(payload, outputDir, options = {}) {
  const repos = await enrichRepoSizes(payload.repos, options);
  const enrichedPayload = { ...payload, repos };

  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(
    path.join(outputDir, `${payload.category}.json`),
    `${JSON.stringify(enrichedPayload, null, 2)}\n`,
    'utf-8',
  );

  return enrichedPayload;
}

function writeDerivedPayload(meta, repos, outputDir) {
  const payload = {
    category: meta.slug,
    label: meta.label,
    title: meta.title,
    source: 'Aggregated from GitInfo ranking datasets',
    lastUpdated: new Date().toISOString(),
    repos,
  };

  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(
    path.join(outputDir, `${meta.slug}.json`),
    `${JSON.stringify(payload, null, 2)}\n`,
    'utf-8',
  );

  return payload;
}

export function writePlaceholder(category, outputDir) {
  const payload = {
    category: category.slug,
    label: category.label,
    title: category.title,
    lastUpdated: new Date().toISOString(),
    repos: [],
  };

  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(
    path.join(outputDir, `${category.slug}.json`),
    `${JSON.stringify(payload, null, 2)}\n`,
    'utf-8',
  );

  return payload;
}

export async function main() {
  const outputDir = path.resolve(process.cwd(), 'public/data/rankings');
  let saved = 0;
  let searchSaved = 0;
  let derivedSaved = 0;
  const failed = [];
  const allRepos = [];

  for (const category of CATEGORIES) {
    try {
      let payload = await syncCategory(category, outputDir);
      if (SIZE_ENRICHED_SLUGS.has(category.slug)) {
        payload = await enrichCategoryPayload(payload, outputDir);
      }
      allRepos.push(...payload.repos);
      saved += 1;
      console.log(`✓ ${category.slug}: ${payload.repos.length} repositories`);
    } catch (error) {
      failed.push(category.slug);
      console.error(`✗ ${category.slug}: ${error.message}`);
    }
  }

  let placeholders = 0;
  for (const category of GITHUB_SEARCH_CATEGORIES) {
    try {
      const payload = await syncGitHubCategory(category, outputDir);
      allRepos.push(...payload.repos);
      searchSaved += 1;
      console.log(`✓ ${category.slug}: ${payload.repos.length} repositories (GitHub Search)`);
    } catch (error) {
      failed.push(category.slug);
      placeholders += 1;
      writePlaceholder(category, outputDir);
      console.error(`✗ ${category.slug}: ${error.message}; wrote empty placeholder`);
    }
  }

  const derived = [
    {
      meta: DERIVED_CATEGORIES.heaviest,
      repos: buildHeaviestRepos(allRepos),
    },
    {
      meta: DERIVED_CATEGORIES.lightest,
      repos: buildLightestRepos(allRepos),
    },
  ];

  for (const entry of derived) {
    const payload = writeDerivedPayload(entry.meta, entry.repos, outputDir);
    derivedSaved += 1;
    console.log(`✓ ${entry.meta.slug}: ${payload.repos.length} repositories (derived)`);
  }

  console.log(
    `\nSaved ${saved}/${CATEGORIES.length} Markdown categories, ${searchSaved}/${GITHUB_SEARCH_CATEGORIES.length} GitHub Search categories, ${derivedSaved} derived categories, and ${placeholders} placeholders to ${outputDir}`,
  );
  if (failed.length) {
    console.warn(`Failed categories: ${failed.join(', ')}`);
  }
  if (saved === 0 && searchSaved === 0) {
    process.exitCode = 1;
  }

  return { saved, searchSaved, derivedSaved, failed, placeholders };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((error) => {
    console.error('Rankings sync failed:', error);
    process.exitCode = 1;
  });
}
