import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderAppsHTML, initAppsEvents } from '../src/apps';

describe('Universal Apps & CLI Page (/apps)', () => {
  let container: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('div');
    container.id = 'apps-view';
    document.body.appendChild(container);
  });

  it('renders Section A (Terminal CLI) and Section B (Native Desktop) content', () => {
    container.innerHTML = renderAppsHTML();

    expect(container.textContent).toContain('Section A: Terminal CLI & Mobile Shell');
    expect(container.textContent).toContain('npx @m5dev/gitinfo');
    expect(container.textContent).toContain('pkg install nodejs');

    expect(container.textContent).toContain('GitInfo Native Edition (Pure C++ & Swift)');
    expect(container.textContent).toContain(
      'Raw Native Performance: 0% Webview bloat • 100% Compiled Machine Code • < 2MB Binary • Instant 0ms Launch',
    );
    expect(container.textContent).toContain('Raw C++20 / Win32');
    expect(container.textContent).toContain('Raw C++ / Native GTK');
    expect(container.textContent).toContain('Pure Swift / SwiftUI');
    expect(container.textContent).toContain('Native Build');
    expect(container.textContent).toContain('Pre-release');
    expect(container.textContent).toContain('Windows');
    expect(container.textContent).toContain('Linux');
    expect(container.textContent).toContain('macOS');
    expect(container.textContent).not.toContain('Tauri');
    expect(container.textContent).not.toContain('Rust');

    const releaseLinks = container.querySelectorAll(
      'a[href="https://github.com/M5Devs/GitInfo/releases"]',
    );
    expect(releaseLinks.length).toBeGreaterThanOrEqual(4);
  });

  it('attaches event listeners for 1-click copy buttons', async () => {
    container.innerHTML = renderAppsHTML();
    const showToastMock = vi.fn();

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: writeTextMock,
      },
      writable: true,
      configurable: true,
    });

    initAppsEvents(container, showToastMock);

    const npxBtn = container.querySelector('#copy-npx-cmd-btn') as HTMLButtonElement;
    npxBtn.click();

    await new Promise((r) => setTimeout(r, 10));

    expect(writeTextMock).toHaveBeenCalledWith('npx @m5dev/gitinfo <owner/repo>');
  });
});
