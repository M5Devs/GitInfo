import { CodebergDriver } from './codeberg';
import { GitHubDriver } from './github';
import { GitLabDriver } from './gitlab';
import type { Platform, PlatformDriver, RepoData } from './types';

const drivers: Record<Platform, PlatformDriver> = {
  github: new GitHubDriver(),
  gitlab: new GitLabDriver(),
  codeberg: new CodebergDriver(),
};

export function getPlatformDriver(platform: Platform): PlatformDriver {
  return drivers[platform];
}

export function fetchPlatformRepo(
  platform: Platform,
  owner: string,
  repo: string,
  tokenOverride?: string
): Promise<RepoData> {
  return drivers[platform].fetchRepo(owner, repo, tokenOverride);
}

export function getPlatformBaseUrl(platform: Platform): string {
  switch (platform) {
    case 'github':
      return 'https://github.com';
    case 'gitlab':
      return 'https://gitlab.com';
    case 'codeberg':
      return 'https://codeberg.org';
  }
}

export function getPlatformLabel(platform: Platform): string {
  switch (platform) {
    case 'github':
      return 'GitHub';
    case 'gitlab':
      return 'GitLab';
    case 'codeberg':
      return 'Codeberg';
  }
}

export {
  getEffectiveGitHubToken,
  getEffectiveGitLabToken,
  getEffectiveCodebergToken,
  getEffectiveGiteaToken,
  getEffectivePlatformToken,
} from './tokens';
