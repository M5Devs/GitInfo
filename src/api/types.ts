export type Platform = 'github' | 'gitlab' | 'codeberg' | 'gitea' | 'gerrit';

export type RepoSizeSource = 'statistics' | 'languages' | 'archive' | 'stream';

export interface IssueMetrics {
  issuesOpen: number;
  issuesClosed: number;
  prsOpen: number;
  prsMerged: number | null;
  prsClosed: number | null;
  issueClosureRate: number | null;
  prMergeRate: number | null;
}

export interface IssueMetricsResult {
  isAvailable: boolean;
  metrics: IssueMetrics | null;
  issuesDisabled: boolean;
  prsDisabled: boolean;
}

export interface IssueStateFlags {
  issuesDisabled?: boolean;
  prsDisabled?: boolean;
}

export interface RepoData {
  platform: Platform;
  host?: string;
  owner: string;
  repo: string;
  name: string;
  description: string;
  isPrivate: boolean;
  sizeRawKb: number;
  sizeSource?: RepoSizeSource;
  isEstimatedSourceSize?: boolean;
  zipSnapshotSizeKb?: number;
  stars: number;
  forks: number;
  openIssues: number;
  commitsCount?: number;
  latestCommitSha?: string;
  latestCommitUrl?: string;
  latestCommit?: string;
  firstCommitDate?: string;
  firstCommitUrl?: string;
  projectAgeFormatted?: string;
  issueMetrics?: IssueMetrics | null;
  issuesDisabled?: boolean;
  prsDisabled?: boolean;
  watchers?: number;
  license: string;
  defaultBranch: string;
  lastPushed: string;
  languages: Record<string, number>;
  zipDownloadUrl: string;
  shallowCloneUrl: string;
  htmlUrl: string;
  avatarUrl: string;
  homepage?: string | null;
  mirrorUrl?: string;
  originalUrl?: string;
}

export interface PlatformDriver {
  readonly platform: Platform;
  fetchRepo(
    owner: string,
    repo: string,
    tokenOverride?: string,
    customHost?: string,
    basePath?: string,
    project?: string
  ): Promise<RepoData>;
  getIssuesAndPrs?(
    owner: string,
    repo: string,
    tokenOverride?: string,
    customHost?: string,
    state?: IssueStateFlags
  ): Promise<IssueMetricsResult>;
}

export class PlatformApiError extends Error {
  platform: Platform;
  status: number;
  isRateLimit: boolean;
  isNotFound: boolean;
  isForbidden: boolean;
  isCorsBlocked: boolean;

  constructor(
    platform: Platform,
    message: string,
    status: number,
    options: { isRateLimit?: boolean; isCorsBlocked?: boolean } = {}
  ) {
    super(message);
    this.name = 'PlatformApiError';
    this.platform = platform;
    this.status = status;
    this.isRateLimit = options.isRateLimit === true;
    this.isNotFound = status === 404;
    this.isForbidden = status === 403;
    this.isCorsBlocked = options.isCorsBlocked === true;
  }
}
