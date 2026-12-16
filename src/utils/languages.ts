export interface LanguageBreakdown {
  name: string;
  bytes: number;
  percentage: number;
  formattedPercentage: string;
  color: string;
}

export interface LanguageCatalogEntry {
  name: string;
  slug: string;
  color: string;
}

export const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: '#3178c6',
  JavaScript: '#f1e05a',
  Python: '#3572A5',
  HTML: '#e34c26',
  CSS: '#563d7c',
  Rust: '#dea584',
  Go: '#00ADD8',
  Java: '#b07219',
  'C++': '#f34b7d',
  C: '#555555',
  'C#': '#178600',
  Ruby: '#701516',
  PHP: '#4F5D95',
  Swift: '#F05138',
  Kotlin: '#A97BFF',
  Vue: '#41b883',
  Svelte: '#ff3e00',
  Shell: '#89e051',
  Dart: '#00B4AB',
  Elixir: '#6e4a7e',
  Zig: '#ec915c',
  Nim: '#ffc200',
  Scala: '#c22d40',
  Lua: '#000080',
  Docker: '#384d54',
  Dockerfile: '#384d54',
  Makefile: '#427819',
  Solidity: '#AA6746',
  Nix: '#7e7eff',
  Assembly: '#6E4C13',
  ActionScript: '#882B0F',
  Haskell: '#5e5086',
  Clojure: '#db5855',
  Julia: '#a270ba',
  R: '#198CE7',
  MATLAB: '#e16737',
  Perl: '#0298c3',
  Groovy: '#4298b8',
  CoffeeScript: '#244776',
  'Vim-script': '#199f4b',
  TeX: '#3D6117',
  'Objective-C': '#438eff',
  PowerShell: '#012456',
  Erlang: '#B83998',
  'F#': '#b845fc',
  OCaml: '#ef7a08',
  Crystal: '#000100',
  Fortran: '#4d41b1',
};

export const LANGUAGE_EXTENSIONS: Record<string, string[]> = {
  TypeScript: ['.ts', '.tsx', '.mts', '.cts'],
  JavaScript: ['.js', '.jsx', '.mjs', '.cjs'],
  Python: ['.py', '.pyw', '.pyi'],
  Rust: ['.rs'],
  Go: ['.go'],
  C: ['.c', '.h'],
  'C++': ['.cpp', '.hpp', '.cc', '.cxx', '.hh', '.hxx', '.h'],
  'C#': ['.cs'],
  Zig: ['.zig'],
  Nim: ['.nim', '.nims'],
  Dart: ['.dart'],
  Swift: ['.swift'],
  Kotlin: ['.kt', '.kts'],
  Java: ['.java'],
  PHP: ['.php', '.phtml'],
  Ruby: ['.rb', '.rake', '.gemspec'],
  Lua: ['.lua'],
  Shell: ['.sh', '.bash', '.zsh', '.fish', '.ksh'],
  HTML: ['.html', '.htm'],
  CSS: ['.css', '.scss', '.sass', '.less'],
  Solidity: ['.sol'],
  Nix: ['.nix'],
  Assembly: ['.asm', '.s', '.nasm'],
  ActionScript: ['.as'],
  Haskell: ['.hs', '.lhs'],
  Elixir: ['.ex', '.exs'],
  Clojure: ['.clj', '.cljs', '.cljc', '.edn'],
  Scala: ['.scala', '.sc'],
  Julia: ['.jl'],
  R: ['.r', '.rmd'],
  MATLAB: ['.m'],
  Perl: ['.pl', '.pm', '.t'],
  Groovy: ['.groovy', '.gradle'],
  CoffeeScript: ['.coffee', '.litcoffee'],
  'Vim-script': ['.vim'],
  TeX: ['.tex', '.sty', '.cls', '.bib'],
  'Objective-C': ['.m', '.mm', '.h'],
  PowerShell: ['.ps1', '.psm1', '.psd1'],
  Vue: ['.vue'],
  Svelte: ['.svelte'],
  Erlang: ['.erl', '.hrl'],
  'F#': ['.fs', '.fsi', '.fsx'],
  OCaml: ['.ml', '.mli'],
  Crystal: ['.cr'],
  Fortran: ['.f', '.for', '.f77', '.f90', '.f95', '.f03'],
  Dockerfile: ['Dockerfile', '.dockerfile'],
  Makefile: ['Makefile', 'makefile', '.mk', '.make'],
  'Jupyter Notebook': ['.ipynb'],
  Markdown: ['.md', '.markdown', '.mdx'],
  JSON: ['.json'],
  YAML: ['.yml', '.yaml'],
  TOML: ['.toml'],
  XML: ['.xml'],
  SQL: ['.sql'],
  Batchfile: ['.bat', '.cmd'],
  CMake: ['CMakeLists.txt', '.cmake'],
  SCSS: ['.scss'],
  Sass: ['.sass'],
  Less: ['.less'],
  Stylus: ['.styl'],
};

export interface SourceTreeEntry {
  path: string;
  type?: string;
  size?: number;
}

export interface LanguageFileEntry {
  path: string;
  size: number;
}

export function getLanguageExtensions(name: string): string[] {
  return LANGUAGE_EXTENSIONS[name] ?? [];
}

export function fileMatchesLanguage(path: string, name: string): boolean {
  const extensions = getLanguageExtensions(name);
  if (extensions.length === 0) return false;

  const lowerPath = path.toLowerCase();
  const basename = lowerPath.split('/').pop() || lowerPath;

  return extensions.some((extension) => {
    const lowerExtension = extension.toLowerCase();
    return lowerExtension.startsWith('.')
      ? lowerPath.endsWith(lowerExtension)
      : basename === lowerExtension;
  });
}

export function filterFilesByLanguage(
  entries: SourceTreeEntry[],
  name: string,
): LanguageFileEntry[] {
  return entries
    .filter(
      (entry) =>
        entry.type === 'blob' &&
        typeof entry.path === 'string' &&
        fileMatchesLanguage(entry.path, name),
    )
    .map((entry) => ({
      path: entry.path,
      size: Number(entry.size || 0),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function totalLanguageFileBytes(files: LanguageFileEntry[]): number {
  return files.reduce((total, file) => total + file.size, 0);
}

export const LANGUAGE_CATALOG: LanguageCatalogEntry[] = [
  { name: 'TypeScript', slug: 'typescript', color: LANGUAGE_COLORS.TypeScript },
  { name: 'JavaScript', slug: 'javascript', color: LANGUAGE_COLORS.JavaScript },
  { name: 'Python', slug: 'python', color: LANGUAGE_COLORS.Python },
  { name: 'Rust', slug: 'rust', color: LANGUAGE_COLORS.Rust },
  { name: 'Go', slug: 'go', color: LANGUAGE_COLORS.Go },
  { name: 'C', slug: 'c', color: LANGUAGE_COLORS.C },
  { name: 'C++', slug: 'cpp', color: LANGUAGE_COLORS['C++'] },
  { name: 'C#', slug: 'csharp', color: LANGUAGE_COLORS['C#'] },
  { name: 'Zig', slug: 'zig', color: LANGUAGE_COLORS.Zig },
  { name: 'Nim', slug: 'nim', color: LANGUAGE_COLORS.Nim },
  { name: 'Dart', slug: 'dart', color: LANGUAGE_COLORS.Dart },
  { name: 'Swift', slug: 'swift', color: LANGUAGE_COLORS.Swift },
  { name: 'Kotlin', slug: 'kotlin', color: LANGUAGE_COLORS.Kotlin },
  { name: 'Java', slug: 'java', color: LANGUAGE_COLORS.Java },
  { name: 'PHP', slug: 'php', color: LANGUAGE_COLORS.PHP },
  { name: 'Ruby', slug: 'ruby', color: LANGUAGE_COLORS.Ruby },
  { name: 'Lua', slug: 'lua', color: LANGUAGE_COLORS.Lua },
  { name: 'Shell', slug: 'shell', color: LANGUAGE_COLORS.Shell },
  { name: 'HTML', slug: 'html', color: LANGUAGE_COLORS.HTML },
  { name: 'CSS', slug: 'css', color: LANGUAGE_COLORS.CSS },
  { name: 'Solidity', slug: 'solidity', color: LANGUAGE_COLORS.Solidity },
  { name: 'Nix', slug: 'nix', color: LANGUAGE_COLORS.Nix },
  { name: 'Assembly', slug: 'assembly', color: LANGUAGE_COLORS.Assembly },
  { name: 'ActionScript', slug: 'actionscript', color: LANGUAGE_COLORS.ActionScript },
  { name: 'Haskell', slug: 'haskell', color: LANGUAGE_COLORS.Haskell },
  { name: 'Elixir', slug: 'elixir', color: LANGUAGE_COLORS.Elixir },
  { name: 'Clojure', slug: 'clojure', color: LANGUAGE_COLORS.Clojure },
  { name: 'Scala', slug: 'scala', color: LANGUAGE_COLORS.Scala },
  { name: 'Julia', slug: 'julia', color: LANGUAGE_COLORS.Julia },
  { name: 'R', slug: 'r', color: LANGUAGE_COLORS.R },
  { name: 'MATLAB', slug: 'matlab', color: LANGUAGE_COLORS.MATLAB },
  { name: 'Perl', slug: 'perl', color: LANGUAGE_COLORS.Perl },
  { name: 'Groovy', slug: 'groovy', color: LANGUAGE_COLORS.Groovy },
  { name: 'CoffeeScript', slug: 'coffeescript', color: LANGUAGE_COLORS.CoffeeScript },
  { name: 'Vim-script', slug: 'vim-script', color: LANGUAGE_COLORS['Vim-script'] },
  { name: 'TeX', slug: 'tex', color: LANGUAGE_COLORS.TeX },
  { name: 'Objective-C', slug: 'objective-c', color: LANGUAGE_COLORS['Objective-C'] },
  { name: 'PowerShell', slug: 'powershell', color: LANGUAGE_COLORS.PowerShell },
  { name: 'Vue', slug: 'vue', color: LANGUAGE_COLORS.Vue },
  { name: 'Svelte', slug: 'svelte', color: LANGUAGE_COLORS.Svelte },
  { name: 'Erlang', slug: 'erlang', color: LANGUAGE_COLORS.Erlang },
  { name: 'F#', slug: 'fsharp', color: LANGUAGE_COLORS['F#'] },
  { name: 'OCaml', slug: 'ocaml', color: LANGUAGE_COLORS.OCaml },
  { name: 'Crystal', slug: 'crystal', color: LANGUAGE_COLORS.Crystal },
  { name: 'Fortran', slug: 'fortran', color: LANGUAGE_COLORS.Fortran },
  { name: 'Dockerfile', slug: 'dockerfile', color: LANGUAGE_COLORS.Dockerfile },
  { name: 'Makefile', slug: 'makefile', color: LANGUAGE_COLORS.Makefile },
];

export function getLanguageColor(name: string): string {
  return LANGUAGE_COLORS[name] || FALLBACK_COLORS[0];
}


const FALLBACK_COLORS = [
  '#6366f1',
  '#ec4899',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#06b6d4',
  '#14b8a6',
  '#f97316',
  '#84cc16',
  '#e11d48',
];

export function calculateLanguageBreakdown(languages: Record<string, number>): LanguageBreakdown[] {
  if (!languages || typeof languages !== 'object') {
    return [];
  }

  const entries = Object.entries(languages).filter(([_, bytes]) => typeof bytes === 'number' && bytes > 0);
  const totalBytes = entries.reduce((acc, [_, bytes]) => acc + bytes, 0);

  if (totalBytes === 0) {
    return [];
  }

  entries.sort((a, b) => b[1] - a[1]);

  let fallbackColorIndex = 0;

  return entries.map(([name, bytes]) => {
    const rawPercentage = (bytes / totalBytes) * 100;
    const percentage = Math.round(rawPercentage * 10) / 10;
    const formattedPercentage = percentage < 0.1 ? '<0.1%' : `${percentage.toFixed(1)}%`;

    let color = LANGUAGE_COLORS[name];
    if (!color) {
      color = FALLBACK_COLORS[fallbackColorIndex % FALLBACK_COLORS.length];
      fallbackColorIndex++;
    }

    return {
      name,
      bytes,
      percentage: Math.max(0.1, percentage),
      formattedPercentage,
      color,
    };
  });
}
