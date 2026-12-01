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
];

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

export async function main() {
  const outputDir = path.resolve(process.cwd(), 'public/data/rankings');
  let saved = 0;
  const failed = [];

  for (const category of CATEGORIES) {
    try {
      const payload = await syncCategory(category, outputDir);
      saved += 1;
      console.log(`✓ ${category.slug}: ${payload.repos.length} repositories`);
    } catch (error) {
      failed.push(category.slug);
      console.error(`✗ ${category.slug}: ${error.message}`);
    }
  }

  console.log(`\nSaved ${saved}/${CATEGORIES.length} categories to ${outputDir}`);
  if (failed.length) {
    console.warn(`Failed categories: ${failed.join(', ')}`);
  }
  if (saved === 0) {
    process.exitCode = 1;
  }

  return { saved, failed };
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
