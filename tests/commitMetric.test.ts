import { beforeEach, describe, expect, it } from 'vitest';
import { renderCommitMetric } from '../src/utils/commitMetric';

function elements(): { value: HTMLElement; label: HTMLElement } {
  document.body.innerHTML = '<span id="value"></span><span id="label"></span>';
  return {
    value: document.getElementById('value') as HTMLElement,
    label: document.getElementById('label') as HTMLElement,
  };
}

describe('renderCommitMetric', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a formatted total count when commitsCount is available', () => {
    const { value, label } = elements();

    renderCommitMetric(value, label, { commitsCount: 1_905_413 });

    expect(label.textContent).toBe('🔨 Commits');
    expect(value.textContent).toBe('1,905,413');
    expect(value.querySelector('a')).toBeNull();
  });

  it('renders a clickable latest-commit SHA instead of treating it as a count', () => {
    const { value, label } = elements();

    renderCommitMetric(value, label, {
      latestCommitSha: 'aab128c',
      latestCommitUrl: 'https://chromium.googlesource.com/chromium/src/+/aab128c',
    });

    expect(label.textContent).toBe('🔨 Latest Commit');
    expect(value.textContent).toBe('aab128c');

    const link = value.querySelector('a');
    expect(link).not.toBeNull();
    expect(link?.textContent).toBe('aab128c');
    expect(link?.getAttribute('href')).toBe(
      'https://chromium.googlesource.com/chromium/src/+/aab128c'
    );
    expect(link?.className).toContain('font-mono');
    expect(link?.className).toContain('text-indigo-400');
    expect(link?.className).toContain('underline');
  });

  it('falls back cleanly when neither a count nor a SHA is available', () => {
    const { value, label } = elements();

    renderCommitMetric(value, label, {});

    expect(label.textContent).toBe('🔨 Commits');
    expect(value.textContent).toBe('—');
  });
});
