import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GitHubDriver } from '../src/api/github';
import { GitLabDriver } from '../src/api/gitlab';
import { CodebergDriver } from '../src/api/codeberg';
import { GiteaDriver } from '../src/api/gitea';
import { getLanguageFileTree } from '../src/api/languageTree';

function jsonResponse(body: unknown, headers: Record<string, string> = {}): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: new Headers(headers),
    json: async () => body,
  } as unknown as Response;
}

const githubRepo = {
  name: 'demo',
  owner: { login: 'acme' },
  description: 'Demo repository',
  private: false,
  size: 1,
  stargazers_count: 10,
  watchers_count: 10,
  forks_count: 2,
  open_issues_count: 5,
  has_issues: false,
  language: 'TypeScript',
  license: null,
  default_branch: 'main',
  pushed_at: '2025-01-01T00:00:00Z',
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-01T00:00:00Z',
  html_url: 'https://github.com/acme/demo',
};

const gitlabProject = {
  name: 'demo',
  path: 'demo',
  path_with_namespace: 'acme/demo',
  description: 'Demo repository',
  visibility: 'public',
  web_url: 'https://gitlab.com/acme/demo',
  avatar_url: null,
  default_branch: 'main',
  last_activity_at: '2025-01-01T00:00:00Z',
  star_count: 10,
  forks_count: 2,
  open_issues_count: 7,
  issues_enabled: false,
  merge_requests_enabled: false,
  statistics: { repository_size: 1024 },
  namespace: { full_path: 'acme' },
  license: null,
};

const codebergRepo = {
  name: 'demo',
  full_name: 'acme/demo',
  description: 'Demo repository',
  private: false,
  size: 1,
  stars_count: 10,
  forks_count: 2,
  open_issues_count: 7,
  has_issues: false,
  has_pull_requests: false,
  watchers_count: 3,
  default_branch: 'main',
  updated_at: '2025-01-01T00:00:00Z',
  html_url: 'https://codeberg.org/acme/demo',
  license: null,
  owner: { login: 'acme' },
};

const giteaRepo = {
  ...codebergRepo,
  html_url: 'https://gitea.com/acme/demo',
  licenses: ['MIT'],
};

describe('Platform compatibility', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('marks GitHub issues as disabled and skips search metric requests', async () => {
    (fetch as any)
      .mockResolvedValueOnce(jsonResponse(githubRepo))
      .mockResolvedValueOnce(jsonResponse({ TypeScript: 1000 }));

    const result = await new GitHubDriver().fetchRepo('acme', 'demo');

    expect(result.issuesDisabled).toBe(true);
    expect(result.issueMetrics).toBeNull();
    expect(result.openIssues).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('marks GitLab issues and merge requests as disabled', async () => {
    (fetch as any)
      .mockResolvedValueOnce(jsonResponse(gitlabProject))
      .mockResolvedValueOnce(jsonResponse({ TypeScript: 1000 }));

    const result = await new GitLabDriver().fetchRepo('acme', 'demo');

    expect(result.issuesDisabled).toBe(true);
    expect(result.prsDisabled).toBe(true);
    expect(result.issueMetrics).toBeNull();
    expect(result.openIssues).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('still loads GitLab pull request metrics when only issues are disabled', async () => {
    (fetch as any)
      .mockResolvedValueOnce(
        jsonResponse({ ...gitlabProject, merge_requests_enabled: true })
      )
      .mockResolvedValueOnce(jsonResponse({ TypeScript: 1000 }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total': '3' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total': '8' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total': '2' }));

    const result = await new GitLabDriver().fetchRepo('acme', 'demo');

    expect(result.issuesDisabled).toBe(true);
    expect(result.prsDisabled).toBe(false);
    expect(result.issueMetrics).toMatchObject({
      issuesOpen: 0,
      issuesClosed: 0,
      prsOpen: 3,
      prsMerged: 8,
      prsClosed: 2,
      issueClosureRate: null,
      prMergeRate: 61.5,
    });
  });

  it('reads GitLab issue and merge request counts from X-Total headers', async () => {
    (fetch as any)
      .mockResolvedValueOnce(
        jsonResponse({ ...gitlabProject, issues_enabled: true, merge_requests_enabled: true })
      )
      .mockResolvedValueOnce(jsonResponse({ TypeScript: 1000 }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total': '12' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total': '36' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total': '5' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total': '15' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total': '5' }));

    const result = await new GitLabDriver().fetchRepo('acme', 'demo');

    expect(result.issueMetrics).toMatchObject({
      issuesOpen: 12,
      issuesClosed: 36,
      issueClosureRate: 75,
      prsOpen: 5,
      prsMerged: 15,
      prsClosed: 5,
      prMergeRate: 60,
    });
    expect(fetch).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('/issues?state=opened&per_page=1'),
      expect.any(Object)
    );
    expect(fetch).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('/issues?state=closed&per_page=1'),
      expect.any(Object)
    );
  });

  it('marks Codeberg issues and pull requests as disabled', async () => {
    (fetch as any)
      .mockResolvedValueOnce(jsonResponse(codebergRepo))
      .mockResolvedValueOnce(jsonResponse({ TypeScript: 1000 }));

    const result = await new CodebergDriver().fetchRepo('acme', 'demo');

    expect(result.issuesDisabled).toBe(true);
    expect(result.prsDisabled).toBe(true);
    expect(result.issueMetrics).toBeNull();
    expect(result.openIssues).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('subtracts merged Codeberg pull requests from the closed count', async () => {
    const closedPullRequests = [
      { merged_at: '2025-01-01T00:00:00Z' },
      { merged_at: '2025-01-02T00:00:00Z' },
      { merged_at: '2025-01-03T00:00:00Z' },
      { merged_at: null },
      { merged_at: null },
      { merged_at: null },
    ];

    (fetch as any)
      .mockResolvedValueOnce(
        jsonResponse({ ...codebergRepo, has_issues: true, has_pull_requests: true })
      )
      .mockResolvedValueOnce(jsonResponse({ TypeScript: 1000 }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total-count': '4' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total-count': '10' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total-count': '2' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total-count': '6' }))
      .mockResolvedValueOnce(jsonResponse(closedPullRequests));

    const result = await new CodebergDriver().fetchRepo('acme', 'demo');

    expect(result.issueMetrics).toMatchObject({
      issuesOpen: 4,
      issuesClosed: 10,
      prsOpen: 2,
      prsMerged: 3,
      prsClosed: 3,
      prMergeRate: 50,
    });
    expect(fetch).toHaveBeenNthCalledWith(
      5,
      expect.stringContaining('/pulls?state=open&limit=1'),
      expect.any(Object)
    );
    expect(fetch).toHaveBeenNthCalledWith(
      6,
      expect.stringContaining('/pulls?state=closed&limit=1'),
      expect.any(Object)
    );
  });

  it('reads Gitea pull request counts from X-Total-Count headers', async () => {
    const closedPullRequests = [
      { merged: true },
      { merged: true },
      { merged: true },
      { merged: true },
      { merged: false },
      { merged: false },
      { merged: false },
      { merged: false },
    ];

    (fetch as any)
      .mockResolvedValueOnce(
        jsonResponse({ ...giteaRepo, has_issues: true, has_pull_requests: true })
      )
      .mockResolvedValueOnce(jsonResponse({ TypeScript: 1000 }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total-count': '6' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total-count': '12' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total-count': '4' }))
      .mockResolvedValueOnce(jsonResponse({}, { 'x-total-count': '8' }))
      .mockResolvedValueOnce(jsonResponse(closedPullRequests));

    const result = await new GiteaDriver().fetchRepo('acme', 'demo');

    expect(result.issueMetrics).toMatchObject({
      issuesOpen: 6,
      issuesClosed: 12,
      issueClosureRate: 66.7,
      prsOpen: 4,
      prsMerged: 4,
      prsClosed: 4,
      prMergeRate: 50,
    });
  });

  it('marks Gitea issues and pull requests as disabled', async () => {
    (fetch as any)
      .mockResolvedValueOnce(jsonResponse(giteaRepo))
      .mockResolvedValueOnce(jsonResponse({ TypeScript: 1000 }));

    const result = await new GiteaDriver().fetchRepo('acme', 'demo');

    expect(result.issuesDisabled).toBe(true);
    expect(result.prsDisabled).toBe(true);
    expect(result.issueMetrics).toBeNull();
    expect(result.openIssues).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('builds GitHub file links for the language tree', async () => {
    (fetch as any).mockResolvedValueOnce(
      jsonResponse({
        tree: [
          { path: 'src/index.ts', type: 'blob', size: 10 },
          { path: 'README.md', type: 'blob', size: 20 },
          { path: 'src', type: 'tree' },
        ],
      })
    );

    const result = await getLanguageFileTree(
      'github',
      undefined,
      'acme',
      'demo',
      'main',
      ['.ts']
    );

    expect(result.available).toBe(true);
    expect(result.files).toEqual([
      {
        path: 'src/index.ts',
        size: 10,
        url: 'https://github.com/acme/demo/blob/main/src/index.ts',
      },
    ]);
  });

  it('builds GitLab file links for the language tree', async () => {
    (fetch as any).mockResolvedValueOnce(
      jsonResponse([
        { path: 'src/index.ts', type: 'blob', size: 10 },
        { path: 'README.md', type: 'blob', size: 20 },
      ])
    );

    const result = await getLanguageFileTree(
      'gitlab',
      undefined,
      'acme',
      'demo',
      'main',
      ['.ts']
    );

    expect(result.files).toEqual([
      {
        path: 'src/index.ts',
        size: 10,
        url: 'https://gitlab.com/acme/demo/-/blob/main/src/index.ts',
      },
    ]);
  });

  it('builds Codeberg file links for the language tree', async () => {
    (fetch as any).mockResolvedValueOnce(
      jsonResponse({
        tree: [{ path: 'src/index.ts', type: 'blob', size: 10 }],
      })
    );

    const result = await getLanguageFileTree(
      'codeberg',
      undefined,
      'acme',
      'demo',
      'main',
      ['.ts']
    );

    expect(result.files[0].url).toBe(
      'https://codeberg.org/acme/demo/src/branch/main/src/index.ts'
    );
  });

  it('builds Gitea file links for the language tree', async () => {
    (fetch as any).mockResolvedValueOnce(
      jsonResponse({
        tree: [{ path: 'src/index.ts', type: 'blob', size: 10 }],
      })
    );

    const result = await getLanguageFileTree(
      'gitea',
      undefined,
      'acme',
      'demo',
      'main',
      ['.ts']
    );

    expect(result.files[0].url).toBe(
      'https://gitea.com/acme/demo/src/branch/main/src/index.ts'
    );
  });

  it('reports an unavailable tree when the platform request fails', async () => {
    (fetch as any).mockResolvedValueOnce({ ok: false, status: 404 });

    const result = await getLanguageFileTree(
      'github',
      undefined,
      'acme',
      'demo',
      'main',
      ['.ts']
    );

    expect(result).toEqual({ available: false, files: [], truncated: false });
  });
});
