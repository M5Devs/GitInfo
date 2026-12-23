import { describe, expect, it } from 'vitest';
import { formatProjectAge } from '../src/utils/formatters';

const NOW = new Date('2026-12-01T00:00:00Z');

describe('formatProjectAge', () => {
  it('keeps the full month and year visible', () => {
    expect(formatProjectAge('2001-08-15T12:00:00Z', NOW)).toBe(
      '🌱 25 years old (First commit: Aug 2001)'
    );
    expect(formatProjectAge('2015-04-10T12:00:00Z', NOW)).toBe(
      '🌱 11 years old (First commit: Apr 2015)'
    );
  });

  it('returns the full label for sub-year ages', () => {
    expect(formatProjectAge('2026-10-01T00:00:00Z', NOW)).toBe(
      '🌱 2 months old (First commit: Oct 2026)'
    );
  });

  it('returns undefined for missing or invalid dates', () => {
    expect(formatProjectAge(undefined, NOW)).toBeUndefined();
    expect(formatProjectAge('', NOW)).toBeUndefined();
    expect(formatProjectAge('not-a-date', NOW)).toBeUndefined();
  });
});
