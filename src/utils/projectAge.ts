export interface FirstCommitInfo {
  date?: string;
  url?: string;
}

export interface FirstCommitMeta {
  firstCommitDate?: string;
  firstCommitUrl?: string;
  projectAgeFormatted?: string;
}

const MONTH_YEAR_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function normalizeCommitDate(value?: string | null): string | undefined {
  if (!value) return undefined;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function pluralize(value: number, singular: string): string {
  return `${value} ${singular}${value === 1 ? '' : 's'}`;
}

export function formatProjectAge(
  value?: string | null,
  now: Date = new Date()
): string | undefined {
  const normalized = normalizeCommitDate(value);
  if (!normalized) return undefined;

  const born = new Date(normalized);
  if (born.getTime() > now.getTime()) {
    return `🌱 Brand new (Born: ${MONTH_YEAR_FORMATTER.format(born)})`;
  }

  let years = now.getUTCFullYear() - born.getUTCFullYear();
  const anniversaryPending =
    now.getUTCMonth() < born.getUTCMonth() ||
    (now.getUTCMonth() === born.getUTCMonth() && now.getUTCDate() < born.getUTCDate());
  if (anniversaryPending) {
    years -= 1;
  }

  if (years >= 1) {
    return `🌱 ${pluralize(years, 'year')} old (Born: ${MONTH_YEAR_FORMATTER.format(born)})`;
  }

  let months =
    (now.getUTCFullYear() - born.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - born.getUTCMonth());
  if (now.getUTCDate() < born.getUTCDate()) {
    months -= 1;
  }
  if (months >= 1) {
    return `🌱 ${pluralize(months, 'month')} old (Born: ${MONTH_YEAR_FORMATTER.format(born)})`;
  }

  const bornDay = Date.UTC(born.getUTCFullYear(), born.getUTCMonth(), born.getUTCDate());
  const nowDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.floor((nowDay - bornDay) / 86_400_000);

  if (days >= 1) {
    return `🌱 ${pluralize(days, 'day')} old (Born: ${MONTH_YEAR_FORMATTER.format(born)})`;
  }

  return `🌱 Brand new (Born: ${MONTH_YEAR_FORMATTER.format(born)})`;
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
