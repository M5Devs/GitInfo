import { CodebergDriver } from './codeberg';
import { GiteaDriver } from './gitea';
import { GitHubDriver } from './github';
import { GitLabDriver } from './gitlab';
import type { Platform, PlatformDriver, RepoData } from './types';

const drivers: Record<Platform, PlatformDriver> = {
  github: new GitHubDriver(),
  gitlab: new GitLabDriver(),
  codeberg: new CodebergDriver(),
  gitea: new GiteaDriver(),
};

export function getPlatformDriver(platform: Platform): PlatformDriver {
  return drivers[platform];
}

export function fetchPlatformRepo(
  platform: Platform,
  owner: string,
  repo: string,
  tokenOverride?: string,
  customHost?: string
): Promise<RepoData> {
  return drivers[platform].fetchRepo(owner, repo, tokenOverride, customHost);
}

export function getPlatformBaseUrl(platform: Platform, customHost?: string): string {
  if (customHost) {
    return `https://${customHost}`;
  }

  switch (platform) {
    case 'github':
      return 'https://github.com';
    case 'gitlab':
      return 'https://gitlab.com';
    case 'codeberg':
      return 'https://codeberg.org';
    case 'gitea':
      return 'https://gitea.com';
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
    case 'gitea':
      return 'Gitea';
  }
}

export {
  getEffectiveGitHubToken,
  getEffectiveGitLabToken,
  getEffectiveCodebergToken,
  getEffectiveGiteaToken,
  getEffectivePlatformToken,
} from './tokens';
