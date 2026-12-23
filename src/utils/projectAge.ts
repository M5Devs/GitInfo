import { formatProjectAge, normalizeCommitDate } from './formatters';

export { formatProjectAge, normalizeCommitDate } from './formatters';

export interface FirstCommitInfo {
  date?: string;
  url?: string;
}

export interface FirstCommitMeta {
  firstCommitDate?: string;
  firstCommitUrl?: string;
  projectAgeFormatted?: string;
}

export function buildFirstCommitMeta(
  date?: string | null,
  url?: string | null
): FirstCommitMeta {
  const firstCommitDate = normalizeCommitDate(date);
  const firstCommitUrl = typeof url === 'string' && url.trim() ? url.trim() : undefined;

  return {
    ...(firstCommitDate ? { firstCommitDate } : {}),
    ...(firstCommitUrl ? { firstCommitUrl } : {}),
    ...(firstCommitDate
      ? { projectAgeFormatted: formatProjectAge(firstCommitDate) }
      : {}),
  };
}
