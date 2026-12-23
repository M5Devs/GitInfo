import { describe, expect, it } from 'vitest';
import {
  buildFirstCommitMeta,
  formatProjectAge,
  normalizeCommitDate,
} from '../src/utils/projectAge';

const NOW = new Date('2026-12-01T00:00:00Z');

describe('project age formatting', () => {
  it('formats a multi-year project age with its birth month', () => {
    expect(formatProjectAge('2018-10-15T12:00:00Z', NOW)).toBe(
      '🌱 8 years old (First commit: Oct 2018)'
    );
  });

  it('handles singular and sub-year ages', () => {
    expect(formatProjectAge('2025-12-01T00:00:00Z', NOW)).toBe(
      '🌱 1 year old (First commit: Dec 2025)'
    );
    expect(formatProjectAge('2026-10-01T00:00:00Z', NOW)).toBe(
      '🌱 2 months old (First commit: Oct 2026)'
    );
    expect(formatProjectAge('2026-11-29T00:00:00Z', NOW)).toBe(
      '🌱 2 days old (First commit: Nov 2026)'
    );
  });

  it('labels invalid, future, and same-day dates sensibly', () => {
    expect(formatProjectAge('not-a-date', NOW)).toBeUndefined();
    expect(formatProjectAge('', NOW)).toBeUndefined();
    expect(formatProjectAge('2027-01-01T00:00:00Z', NOW)).toBe(
      '🌱 Brand new (First commit: Jan 2027)'
    );
    expect(formatProjectAge('2026-12-01T00:00:00Z', NOW)).toBe(
      '🌱 Brand new (First commit: Dec 2026)'
    );
  });

  it('normalizes committer timestamps to ISO strings', () => {
    expect(normalizeCommitDate('Wed Mar 26 20:38:51 2025 -0700')).toBe(
      '2025-03-27T03:38:51.000Z'
    );
  });
});

describe('first commit metadata', () => {
  it('builds the date, URL, and formatted age fields together', () => {
    const meta = buildFirstCommitMeta(
      '2018-10-15T12:00:00Z',
      'https://github.com/acme/demo/commit/root'
    );

    expect(meta.firstCommitDate).toBe('2018-10-15T12:00:00.000Z');
    expect(meta.firstCommitUrl).toBe('https://github.com/acme/demo/commit/root');
    expect(meta.projectAgeFormatted).toMatch(/^🌱 .* \(First commit: Oct 2018\)$/);
  });

  it('keeps creation dates even when no initial commit URL exists', () => {
    const meta = buildFirstCommitMeta('2020-01-02T00:00:00Z');

    expect(meta).toMatchObject({
      firstCommitDate: '2020-01-02T00:00:00.000Z',
    });
    expect(meta.firstCommitUrl).toBeUndefined();
    expect(meta.projectAgeFormatted).toContain('First commit: Jan 2020');
  });

  it('returns no fields for a missing date', () => {
    expect(buildFirstCommitMeta(undefined, 'https://example.com/commit/1')).toEqual({
      firstCommitUrl: 'https://example.com/commit/1',
    });
  });
});
