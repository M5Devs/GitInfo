import { describe, it, expect } from 'vitest';
import {
  LANGUAGE_EXTENSIONS,
  fileMatchesLanguage,
  filterFilesByLanguage,
  getLanguageExtensions,
  totalLanguageFileBytes,
} from '../src/utils/languages';

describe('language file extension mapping', () => {
  it('maps common languages to their source extensions', () => {
    expect(getLanguageExtensions('Python')).toEqual(['.py', '.pyw', '.pyi']);
    expect(getLanguageExtensions('Rust')).toEqual(['.rs']);
    expect(getLanguageExtensions('TypeScript')).toEqual(['.ts', '.tsx', '.mts', '.cts']);
    expect(getLanguageExtensions('C++')).toEqual([
      '.cpp',
      '.hpp',
      '.cc',
      '.cxx',
      '.hh',
      '.hxx',
      '.h',
    ]);
    expect(LANGUAGE_EXTENSIONS.Dockerfile).toContain('Dockerfile');
    expect(LANGUAGE_EXTENSIONS.Makefile).toContain('Makefile');
  });

  it('matches dotted extensions and special filenames case-insensitively', () => {
    expect(fileMatchesLanguage('scripts/build.py', 'Python')).toBe(true);
    expect(fileMatchesLanguage('src/App.TSX', 'TypeScript')).toBe(true);
    expect(fileMatchesLanguage('Dockerfile', 'Dockerfile')).toBe(true);
    expect(fileMatchesLanguage('docker/Dockerfile.dev', 'Dockerfile')).toBe(false);
    expect(fileMatchesLanguage('README.md', 'Python')).toBe(false);
    expect(fileMatchesLanguage('README.md', 'Unknown Language')).toBe(false);
  });

  it('filters blob entries for a selected language and ignores trees', () => {
    const entries = [
      { path: 'scripts/build.py', type: 'blob', size: 2048 },
      { path: 'src/app.ts', type: 'blob', size: 1024 },
      { path: 'src/component.tsx', type: 'blob', size: 512 },
      { path: 'src', type: 'tree', size: 0 },
      { path: 'README.md', type: 'blob', size: 100 },
      { path: 'Dockerfile', type: 'blob', size: 20 },
    ];

    const pythonFiles = filterFilesByLanguage(entries, 'Python');
    expect(pythonFiles).toEqual([{ path: 'scripts/build.py', size: 2048 }]);
    expect(totalLanguageFileBytes(pythonFiles)).toBe(2048);

    const typescriptFiles = filterFilesByLanguage(entries, 'TypeScript');
    expect(typescriptFiles.map((file) => file.path)).toEqual([
      'src/app.ts',
      'src/component.tsx',
    ]);

    expect(filterFilesByLanguage(entries, 'Dockerfile')).toEqual([
      { path: 'Dockerfile', size: 20 },
    ]);
  });

  it('returns no files for a language without known extensions', () => {
    expect(filterFilesByLanguage([{ path: 'file.xyz', type: 'blob', size: 1 }], 'Unknown')).toEqual(
      [],
    );
  });
});
