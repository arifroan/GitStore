export type CodeTokenType =
  | 'plain'
  | 'comment'
  | 'string'
  | 'keyword'
  | 'number'
  | 'property'
  | 'type'
  | 'function'
  | 'tag'
  | 'decorator'
  | 'addition'
  | 'deletion';

export interface CodeToken {
  type: CodeTokenType;
  text: string;
}

export interface FileLanguageInfo {
  id: string;
  label: string;
  isMarkdown: boolean;
  isRasterImage: boolean;
}

/**
 * Shared WCAG-AA calibrated syntax highlighting palette for both Light and Dark themes.
 */
export const CODE_TOKEN_CLASSES: Record<CodeTokenType, string> = {
  plain: 'text-[#111318] dark:text-slate-100',
  comment: 'text-slate-500 dark:text-slate-400 italic',
  string: 'text-emerald-700 dark:text-emerald-300',
  keyword: 'text-blue-700 dark:text-sky-400 font-medium',
  number: 'text-amber-700 dark:text-amber-300',
  property: 'text-indigo-700 dark:text-indigo-300',
  type: 'text-teal-700 dark:text-teal-300',
  function: 'text-violet-700 dark:text-violet-300',
  tag: 'text-rose-700 dark:text-rose-400',
  decorator: 'text-fuchsia-700 dark:text-fuchsia-300',
  addition: 'text-emerald-800 dark:text-emerald-300 bg-emerald-500/12',
  deletion: 'text-rose-800 dark:text-rose-300 bg-rose-500/12',
};

const EXTENSION_MAP: Record<string, { id: string; label: string }> = {
  ts: { id: 'ts', label: 'TypeScript' },
  tsx: { id: 'ts', label: 'TypeScript JSX' },
  mts: { id: 'ts', label: 'TypeScript' },
  cts: { id: 'ts', label: 'TypeScript' },
  js: { id: 'js', label: 'JavaScript' },
  jsx: { id: 'js', label: 'JavaScript JSX' },
  mjs: { id: 'js', label: 'JavaScript' },
  cjs: { id: 'js', label: 'JavaScript' },
  py: { id: 'python', label: 'Python' },
  pyi: { id: 'python', label: 'Python' },
  rs: { id: 'rust', label: 'Rust' },
  go: { id: 'go', label: 'Go' },
  json: { id: 'json', label: 'JSON' },
  jsonc: { id: 'json', label: 'JSONC' },
  json5: { id: 'json', label: 'JSON5' },
  yaml: { id: 'yaml', label: 'YAML' },
  yml: { id: 'yaml', label: 'YAML' },
  toml: { id: 'toml', label: 'TOML' },
  md: { id: 'markdown', label: 'Markdown' },
  mdx: { id: 'markdown', label: 'MDX' },
  sh: { id: 'shell', label: 'Shell' },
  bash: { id: 'shell', label: 'Bash' },
  zsh: { id: 'shell', label: 'Zsh' },
  fish: { id: 'shell', label: 'Fish' },
  ps1: { id: 'shell', label: 'PowerShell' },
  css: { id: 'css', label: 'CSS' },
  scss: { id: 'css', label: 'SCSS' },
  less: { id: 'css', label: 'Less' },
  html: { id: 'html', label: 'HTML' },
  htm: { id: 'html', label: 'HTML' },
  xml: { id: 'html', label: 'XML' },
  svg: { id: 'html', label: 'SVG (XML)' },
  vue: { id: 'html', label: 'Vue' },
  svelte: { id: 'html', label: 'Svelte' },
  sql: { id: 'sql', label: 'SQL' },
  c: { id: 'c', label: 'C' },
  h: { id: 'c', label: 'C Header' },
  cpp: { id: 'c', label: 'C++' },
  cc: { id: 'c', label: 'C++' },
  cxx: { id: 'c', label: 'C++' },
  hpp: { id: 'c', label: 'C++ Header' },
  cs: { id: 'java', label: 'C#' },
  java: { id: 'java', label: 'Java' },
  kt: { id: 'java', label: 'Kotlin' },
  kts: { id: 'java', label: 'Kotlin' },
  swift: { id: 'swift', label: 'Swift' },
  dart: { id: 'java', label: 'Dart' },
  zig: { id: 'rust', label: 'Zig' },
  rb: { id: 'python', label: 'Ruby' },
  php: { id: 'js', label: 'PHP' },
  lua: { id: 'python', label: 'Lua' },
  dockerfile: { id: 'shell', label: 'Dockerfile' },
  ini: { id: 'toml', label: 'INI' },
  conf: { id: 'toml', label: 'Config' },
  env: { id: 'shell', label: 'Env' },
  diff: { id: 'diff', label: 'Diff' },
  patch: { id: 'diff', label: 'Patch' },
  graphql: { id: 'graphql', label: 'GraphQL' },
  gql: { id: 'graphql', label: 'GraphQL' },
  txt: { id: 'text', label: 'Plain Text' },
};

const FENCE_ALIAS_MAP: Record<string, { id: string; label: string }> = {
  typescript: { id: 'ts', label: 'TypeScript' },
  ts: { id: 'ts', label: 'TypeScript' },
  tsx: { id: 'ts', label: 'TSX' },
  javascript: { id: 'js', label: 'JavaScript' },
  js: { id: 'js', label: 'JavaScript' },
  jsx: { id: 'js', label: 'JSX' },
  mjs: { id: 'js', label: 'JavaScript' },
  cjs: { id: 'js', label: 'JavaScript' },
  python: { id: 'python', label: 'Python' },
  py: { id: 'python', label: 'Python' },
  py3: { id: 'python', label: 'Python' },
  rust: { id: 'rust', label: 'Rust' },
  rs: { id: 'rust', label: 'Rust' },
  go: { id: 'go', label: 'Go' },
  golang: { id: 'go', label: 'Go' },
  json: { id: 'json', label: 'JSON' },
  jsonc: { id: 'json', label: 'JSONC' },
  json5: { id: 'json', label: 'JSON5' },
  yaml: { id: 'yaml', label: 'YAML' },
  yml: { id: 'yaml', label: 'YAML' },
  toml: { id: 'toml', label: 'TOML' },
  ini: { id: 'toml', label: 'INI' },
  markdown: { id: 'markdown', label: 'Markdown' },
  md: { id: 'markdown', label: 'Markdown' },
  mdx: { id: 'markdown', label: 'MDX' },
  sh: { id: 'shell', label: 'Shell' },
  shell: { id: 'shell', label: 'Shell' },
  bash: { id: 'shell', label: 'Bash' },
  zsh: { id: 'shell', label: 'Zsh' },
  console: { id: 'shell', label: 'Terminal' },
  terminal: { id: 'shell', label: 'Terminal' },
  powershell: { id: 'shell', label: 'PowerShell' },
  ps1: { id: 'shell', label: 'PowerShell' },
  pwsh: { id: 'shell', label: 'PowerShell' },
  dockerfile: { id: 'shell', label: 'Dockerfile' },
  docker: { id: 'shell', label: 'Dockerfile' },
  makefile: { id: 'shell', label: 'Makefile' },
  make: { id: 'shell', label: 'Makefile' },
  env: { id: 'shell', label: 'Env' },
  dotenv: { id: 'shell', label: 'Env' },
  css: { id: 'css', label: 'CSS' },
  scss: { id: 'css', label: 'SCSS' },
  sass: { id: 'css', label: 'Sass' },
  less: { id: 'css', label: 'Less' },
  html: { id: 'html', label: 'HTML' },
  htm: { id: 'html', label: 'HTML' },
  xml: { id: 'html', label: 'XML' },
  svg: { id: 'html', label: 'SVG' },
  vue: { id: 'html', label: 'Vue' },
  svelte: { id: 'html', label: 'Svelte' },
  sql: { id: 'sql', label: 'SQL' },
  postgres: { id: 'sql', label: 'PostgreSQL' },
  postgresql: { id: 'sql', label: 'PostgreSQL' },
  mysql: { id: 'sql', label: 'MySQL' },
  sqlite: { id: 'sql', label: 'SQLite' },
  c: { id: 'c', label: 'C' },
  cpp: { id: 'c', label: 'C++' },
  'c++': { id: 'c', label: 'C++' },
  cxx: { id: 'c', label: 'C++' },
  objc: { id: 'c', label: 'Objective-C' },
  java: { id: 'java', label: 'Java' },
  kotlin: { id: 'java', label: 'Kotlin' },
  kt: { id: 'java', label: 'Kotlin' },
  csharp: { id: 'java', label: 'C#' },
  'c#': { id: 'java', label: 'C#' },
  cs: { id: 'java', label: 'C#' },
  dart: { id: 'java', label: 'Dart' },
  swift: { id: 'swift', label: 'Swift' },
  ruby: { id: 'python', label: 'Ruby' },
  rb: { id: 'python', label: 'Ruby' },
  php: { id: 'js', label: 'PHP' },
  zig: { id: 'rust', label: 'Zig' },
  diff: { id: 'diff', label: 'Diff' },
  patch: { id: 'diff', label: 'Patch' },
  graphql: { id: 'graphql', label: 'GraphQL' },
  gql: { id: 'graphql', label: 'GraphQL' },
  text: { id: 'text', label: 'Text' },
  txt: { id: 'text', label: 'Text' },
  plaintext: { id: 'text', label: 'Text' },
};

const RASTER_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico']);

export function normalizeLanguageHint(rawHint: string): { id: string; label: string } {
  const cleaned = rawHint
    .trim()
    .toLowerCase()
    .replace(/^language-/, '')
    .replace(/^lang-/, '')
    .replace(/\{.*$/, '');

  if (!cleaned) {
    return { id: 'text', label: 'Text' };
  }

  if (FENCE_ALIAS_MAP[cleaned]) {
    return FENCE_ALIAS_MAP[cleaned];
  }

  if (EXTENSION_MAP[cleaned]) {
    return EXTENSION_MAP[cleaned];
  }

  return { id: 'text', label: rawHint.trim() };
}

export function detectFileLanguage(filename: string): FileLanguageInfo {
  const base = filename.split('/').pop() ?? filename;
  const lower = base.toLowerCase();

  if (lower === 'dockerfile' || lower.startsWith('dockerfile.')) {
    return { id: 'shell', label: 'Dockerfile', isMarkdown: false, isRasterImage: false };
  }
  if (lower === 'makefile' || lower === 'gnumakefile') {
    return { id: 'shell', label: 'Makefile', isMarkdown: false, isRasterImage: false };
  }
  if (lower === 'license' || lower === 'licence' || lower === 'copying') {
    return { id: 'text', label: 'License', isMarkdown: false, isRasterImage: false };
  }
  if (lower.startsWith('.env')) {
    return { id: 'shell', label: 'Env Config', isMarkdown: false, isRasterImage: false };
  }

  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx > 0 ? lower.slice(dotIdx + 1) : '';
  if (ext && RASTER_IMAGE_EXTS.has(ext)) {
    return {
      id: 'image',
      label: ext.toUpperCase() + ' Image',
      isMarkdown: false,
      isRasterImage: true,
    };
  }

  const mapped = ext ? EXTENSION_MAP[ext] : undefined;
  if (mapped) {
    return {
      id: mapped.id,
      label: mapped.label,
      isMarkdown: mapped.id === 'markdown',
      isRasterImage: false,
    };
  }

  return { id: 'text', label: 'Plain Text', isMarkdown: false, isRasterImage: false };
}

const KEY_FILE_RANKS: Record<string, number> = {
  'package.json': 1,
  'cargo.toml': 2,
  'pyproject.toml': 3,
  'go.mod': 4,
  'requirements.txt': 5,
  'readme.md': 6,
  'readme.mdx': 7,
  dockerfile: 8,
  'docker-compose.yml': 9,
  'docker-compose.yaml': 9,
  'compose.yml': 9,
  'compose.yaml': 9,
  makefile: 10,
  'tsconfig.json': 11,
  'vite.config.ts': 12,
  'vite.config.js': 12,
  'next.config.ts': 13,
  'next.config.mjs': 13,
  'next.config.js': 13,
  'index.html': 14,
  'main.rs': 15,
  'lib.rs': 15,
  'main.go': 15,
  'main.py': 15,
  'app.py': 15,
  'server.ts': 16,
  'server.js': 16,
  'index.ts': 16,
  'index.tsx': 16,
  'index.js': 16,
  'app.tsx': 16,
  license: 20,
  'license.md': 20,
  'license.txt': 20,
  'contributing.md': 22,
  'changelog.md': 24,
  'security.md': 25,
  '.env.example': 26,
  gemfile: 27,
  'pom.xml': 28,
  'build.gradle': 28,
  'cmakelists.txt': 29,
};

export function getKeyFilePriority(filename: string): number | null {
  const lower = filename.toLowerCase();
  if (lower in KEY_FILE_RANKS) {
    return KEY_FILE_RANKS[lower];
  }
  if (lower.startsWith('readme.')) return 7;
  if (lower.startsWith('dockerfile.')) return 8;
  if (lower.startsWith('license')) return 21;
  return null;
}

const KEYWORD_SETS: Record<string, Set<string>> = {
  ts: new Set([
    'import', 'export', 'from', 'default', 'const', 'let', 'var', 'function', 'return',
    'async', 'await', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue',
    'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends', 'implements', 'interface',
    'type', 'enum', 'public', 'private', 'protected', 'readonly', 'as', 'in', 'of', 'typeof',
    'keyof', 'void', 'null', 'undefined', 'true', 'false', 'this', 'super', 'static', 'satisfies',
    'declare', 'abstract', 'override', 'namespace', 'module', 'yield', 'instanceof', 'delete',
  ]),
  js: new Set([
    'import', 'export', 'from', 'default', 'const', 'let', 'var', 'function', 'return',
    'async', 'await', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue',
    'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends', 'in', 'of', 'typeof',
    'void', 'null', 'undefined', 'true', 'false', 'this', 'super', 'static', 'yield', 'instanceof',
    'delete',
  ]),
  python: new Set([
    'import', 'from', 'as', 'def', 'class', 'return', 'yield', 'async', 'await', 'if',
    'elif', 'else', 'for', 'while', 'break', 'continue', 'pass', 'try', 'except', 'finally',
    'raise', 'with', 'lambda', 'and', 'or', 'not', 'in', 'is', 'None', 'True', 'False',
    'global', 'nonlocal', 'assert', 'del', 'match', 'case', 'self', 'cls',
  ]),
  rust: new Set([
    'use', 'mod', 'pub', 'fn', 'let', 'mut', 'const', 'static', 'struct', 'enum', 'trait',
    'impl', 'for', 'in', 'while', 'loop', 'if', 'else', 'match', 'return', 'break',
    'continue', 'async', 'await', 'move', 'ref', 'where', 'type', 'crate', 'self', 'Self',
    'super', 'true', 'false', 'unsafe', 'extern', 'dyn', 'as', 'Some', 'None', 'Ok', 'Err',
  ]),
  go: new Set([
    'package', 'import', 'func', 'var', 'const', 'type', 'struct', 'interface', 'map',
    'chan', 'go', 'defer', 'return', 'if', 'else', 'for', 'range', 'switch', 'case',
    'default', 'select', 'break', 'continue', 'fallthrough', 'nil', 'true', 'false', 'make',
    'len', 'cap', 'append', 'error', 'string', 'int', 'bool', 'byte', 'any',
  ]),
  shell: new Set([
    'if', 'then', 'else', 'elif', 'fi', 'for', 'do', 'done', 'while', 'case', 'esac',
    'in', 'function', 'export', 'local', 'return', 'exit', 'set', 'echo', 'printf', 'cd',
    'mkdir', 'rm', 'cp', 'mv', 'ls', 'cat', 'grep', 'sed', 'awk', 'chmod', 'chown', 'sudo',
    'git', 'npm', 'npx', 'pnpm', 'yarn', 'bun', 'cargo', 'rustc', 'go', 'python', 'python3',
    'pip', 'pip3', 'uv', 'brew', 'apt', 'apt-get', 'docker', 'kubectl', 'helm', 'curl', 'wget',
    'tar', 'unzip', 'make', 'cmake', 'ollama', 'gh', 'ssh', 'scp',
    'FROM', 'RUN', 'COPY', 'WORKDIR', 'ENV', 'EXPOSE', 'CMD', 'ENTRYPOINT', 'ARG', 'ADD',
    'USER', 'LABEL', 'VOLUME', 'HEALTHCHECK', 'SHELL', 'AS',
  ]),
  sql: new Set([
    'SELECT', 'FROM', 'WHERE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'FULL', 'ON', 'AS',
    'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'INDEX', 'VIEW',
    'ALTER', 'DROP', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'NOT', 'NULL', 'AND', 'OR',
    'ORDER', 'BY', 'GROUP', 'HAVING', 'LIMIT', 'OFFSET', 'DISTINCT', 'UNION', 'ALL', 'CASE',
    'WHEN', 'THEN', 'ELSE', 'END', 'WITH', 'RETURNING', 'DEFAULT', 'UNIQUE', 'EXISTS', 'IN',
    'select', 'from', 'where', 'join', 'left', 'right', 'inner', 'outer', 'on', 'as',
    'insert', 'into', 'values', 'update', 'set', 'delete', 'create', 'table', 'index',
    'alter', 'drop', 'primary', 'key', 'not', 'null', 'and', 'or', 'order', 'by', 'group',
    'having', 'limit', 'offset', 'distinct', 'union', 'with', 'returning', 'exists', 'in',
  ]),
  c: new Set([
    'include', 'define', 'ifdef', 'ifndef', 'endif', 'pragma', 'if', 'else', 'for', 'while', 'do',
    'switch', 'case', 'default', 'break', 'continue', 'return', 'struct', 'union', 'enum',
    'typedef', 'const', 'constexpr', 'static', 'extern', 'void', 'int', 'char', 'float', 'double',
    'long', 'short', 'unsigned', 'signed', 'bool', 'true', 'false', 'NULL', 'nullptr',
    'class', 'public', 'private', 'protected', 'namespace', 'template', 'typename', 'auto',
    'virtual', 'override', 'new', 'delete', 'sizeof', 'using', 'inline', 'noexcept',
  ]),
  java: new Set([
    'package', 'import', 'public', 'private', 'protected', 'class', 'interface', 'enum', 'record',
    'extends', 'implements', 'static', 'final', 'abstract', 'void', 'return', 'if', 'else',
    'for', 'while', 'switch', 'case', 'default', 'break', 'continue', 'try', 'catch', 'finally',
    'throw', 'throws', 'new', 'this', 'super', 'null', 'true', 'false', 'val', 'var', 'fun',
    'async', 'await', 'override', 'sealed', 'data', 'object', 'companion', 'suspend',
  ]),
  swift: new Set([
    'import', 'let', 'var', 'func', 'class', 'struct', 'enum', 'protocol', 'extension', 'actor',
    'return', 'if', 'else', 'guard', 'for', 'in', 'while', 'switch', 'case', 'default',
    'try', 'catch', 'throw', 'throws', 'async', 'await', 'public', 'private', 'internal',
    'fileprivate', 'open', 'static', 'nil', 'true', 'false', 'self', 'Self', 'init', 'deinit',
  ]),
  graphql: new Set([
    'query', 'mutation', 'subscription', 'fragment', 'on', 'type', 'interface', 'union',
    'enum', 'input', 'scalar', 'extend', 'implements', 'directive', 'schema', 'true', 'false', 'null',
  ]),
};

const BUILTIN_TYPE_SETS: Record<string, Set<string>> = {
  ts: new Set(['string', 'number', 'boolean', 'unknown', 'never', 'any', 'bigint', 'symbol', 'object']),
  rust: new Set(['i8', 'i16', 'i32', 'i64', 'i128', 'isize', 'u8', 'u16', 'u32', 'u64', 'u128', 'usize', 'f32', 'f64', 'bool', 'char', 'str']),
  go: new Set(['int8', 'int16', 'int32', 'int64', 'uint', 'uint8', 'uint16', 'uint32', 'uint64', 'float32', 'float64', 'rune', 'uintptr']),
  python: new Set(['int', 'float', 'str', 'bool', 'list', 'dict', 'set', 'tuple', 'bytes', 'object']),
};

const HASH_COMMENT_LANGS = new Set(['python', 'yaml', 'toml', 'shell', 'graphql']);
const SLASH_COMMENT_LANGS = new Set(['ts', 'js', 'rust', 'go', 'c', 'java', 'swift', 'css', 'json']);

interface BlockScanState {
  inBlockComment: boolean;
  inHtmlComment: boolean;
  pythonTripleQuote: '"""' | "'''" | null;
}

function createPush(tokens: CodeToken[]) {
  return (type: CodeTokenType, text: string) => {
    if (!text) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.type === type) {
      prev.text += text;
    } else {
      tokens.push({ type, text });
    }
  };
}

function tokenizeHtmlLine(line: string, state: BlockScanState): CodeToken[] {
  const tokens: CodeToken[] = [];
  const push = createPush(tokens);
  let i = 0;

  while (i < line.length) {
    if (state.inHtmlComment) {
      const endIdx = line.indexOf('-->', i);
      if (endIdx >= 0) {
        push('comment', line.slice(i, endIdx + 3));
        state.inHtmlComment = false;
        i = endIdx + 3;
      } else {
        push('comment', line.slice(i));
        break;
      }
      continue;
    }

    if (line.startsWith('<!--', i)) {
      const endIdx = line.indexOf('-->', i + 4);
      if (endIdx >= 0) {
        push('comment', line.slice(i, endIdx + 3));
        i = endIdx + 3;
      } else {
        push('comment', line.slice(i));
        state.inHtmlComment = true;
        break;
      }
      continue;
    }

    if (line[i] === '<') {
      const closeIdx = line.indexOf('>', i + 1);
      const tagSlice = closeIdx >= 0 ? line.slice(i, closeIdx + 1) : line.slice(i);
      // Parse opening/closing tag name + attributes safely
      let k = 0;
      const openMatch = tagSlice.match(/^<\/?!?[A-Za-z0-9:_-]+/);
      if (openMatch) {
        push('tag', openMatch[0]);
        k = openMatch[0].length;
      } else {
        push('plain', '<');
        k = 1;
      }

      while (k < tagSlice.length) {
        const tc = tagSlice[k];
        if (tc === '>' || (tc === '/' && tagSlice[k + 1] === '>')) {
          push('tag', tagSlice.slice(k));
          break;
        }
        if (tc === '"' || tc === "'") {
          let end = k + 1;
          while (end < tagSlice.length && tagSlice[end] !== tc) end += 1;
          if (end < tagSlice.length) end += 1;
          push('string', tagSlice.slice(k, end));
          k = end;
          continue;
        }
        if (/[A-Za-z_@:#-]/.test(tc)) {
          let end = k + 1;
          while (end < tagSlice.length && /[A-Za-z0-9_.:@-]/.test(tagSlice[end])) end += 1;
          push('property', tagSlice.slice(k, end));
          k = end;
          continue;
        }
        push('plain', tc);
        k += 1;
      }

      i = closeIdx >= 0 ? closeIdx + 1 : line.length;
      continue;
    }

    const nextTag = line.indexOf('<', i);
    if (nextTag >= 0) {
      push('plain', line.slice(i, nextTag));
      i = nextTag;
    } else {
      push('plain', line.slice(i));
      break;
    }
  }

  return tokens;
}

function tokenizeCssLine(line: string, state: BlockScanState): CodeToken[] {
  const tokens: CodeToken[] = [];
  const push = createPush(tokens);
  let i = 0;

  while (i < line.length) {
    if (state.inBlockComment) {
      const endIdx = line.indexOf('*/', i);
      if (endIdx >= 0) {
        push('comment', line.slice(i, endIdx + 2));
        state.inBlockComment = false;
        i = endIdx + 2;
      } else {
        push('comment', line.slice(i));
        break;
      }
      continue;
    }

    const ch = line[i];
    if (ch === '/' && line[i + 1] === '*') {
      const endIdx = line.indexOf('*/', i + 2);
      if (endIdx >= 0) {
        push('comment', line.slice(i, endIdx + 2));
        i = endIdx + 2;
      } else {
        push('comment', line.slice(i));
        state.inBlockComment = true;
        break;
      }
      continue;
    }
    if (ch === '/' && line[i + 1] === '/') {
      push('comment', line.slice(i));
      break;
    }
    if (ch === '@' && /[a-zA-Z-]/.test(line[i + 1] ?? '')) {
      let j = i + 1;
      while (j < line.length && /[a-zA-Z0-9_-]/.test(line[j])) j += 1;
      push('decorator', line.slice(i, j));
      i = j;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === ch) {
          j += 1;
          break;
        }
        j += 1;
      }
      push('string', line.slice(i, j));
      i = j;
      continue;
    }
    if (ch === '#' && /[0-9a-fA-F]{3,8}\b/.test(line.slice(i + 1))) {
      let j = i + 1;
      while (j < line.length && /[0-9a-fA-F]/.test(line[j])) j += 1;
      push('number', line.slice(i, j));
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z0-9_-]/.test(line[i - 1]))) {
      let j = i + 1;
      while (j < line.length && /[0-9.]/.test(line[j])) j += 1;
      while (j < line.length && /[a-zA-Z%]/.test(line[j])) j += 1;
      push('number', line.slice(i, j));
      i = j;
      continue;
    }
    if (/[a-zA-Z_-]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[a-zA-Z0-9_-]/.test(line[j])) j += 1;
      const word = line.slice(i, j);
      const after = line.slice(j).trimStart();
      if (after.startsWith(':') && !after.startsWith('::')) {
        push('property', word);
      } else if (after.startsWith('(')) {
        push('function', word);
      } else if (word.startsWith('--')) {
        push('decorator', word);
      } else {
        push('plain', word);
      }
      i = j;
      continue;
    }
    push('plain', ch);
    i += 1;
  }

  return tokens;
}

function tokenizeMarkdownLine(line: string): CodeToken[] {
  const trimmed = line.trimStart();
  if (/^#{1,6}\s/.test(trimmed)) {
    return [{ type: 'keyword', text: line }];
  }
  if (/^(`{3,}|~{3,})/.test(trimmed)) {
    return [{ type: 'decorator', text: line }];
  }
  if (trimmed.startsWith('>')) {
    return [{ type: 'comment', text: line }];
  }

  const tokens: CodeToken[] = [];
  const push = createPush(tokens);
  let i = 0;

  while (i < line.length) {
    if (line[i] === '`') {
      const end = line.indexOf('`', i + 1);
      if (end > i) {
        push('string', line.slice(i, end + 1));
        i = end + 1;
        continue;
      }
    }
    if (line[i] === '[' || (line[i] === '!' && line[i + 1] === '[')) {
      const linkMatch = line.slice(i).match(/^!?\[[^\]]+\]\([^)]+\)/);
      if (linkMatch) {
        push('property', linkMatch[0]);
        i += linkMatch[0].length;
        continue;
      }
    }
    if (line.startsWith('**', i)) {
      const end = line.indexOf('**', i + 2);
      if (end > i) {
        push('type', line.slice(i, end + 2));
        i = end + 2;
        continue;
      }
    }
    push('plain', line[i]);
    i += 1;
  }

  return tokens;
}

function tokenizeDiffLine(line: string): CodeToken[] {
  if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ')) {
    return [{ type: 'property', text: line }];
  }
  if (line.startsWith('@@')) {
    return [{ type: 'keyword', text: line }];
  }
  if (line.startsWith('+')) {
    return [{ type: 'addition', text: line }];
  }
  if (line.startsWith('-')) {
    return [{ type: 'deletion', text: line }];
  }
  return [{ type: 'plain', text: line }];
}

function tokenizeLineWithState(
  line: string,
  languageId: string,
  state: BlockScanState
): CodeToken[] {
  if (!line) return [];
  if (languageId === 'text' || languageId === 'image') {
    return [{ type: 'plain', text: line }];
  }

  // Cap per-line tokenization for minified files to guarantee instant rendering
  if (line.length > 600) {
    return [{ type: 'plain', text: line }];
  }

  if (languageId === 'diff') {
    return tokenizeDiffLine(line);
  }
  if (languageId === 'markdown') {
    return tokenizeMarkdownLine(line);
  }
  if (languageId === 'html') {
    return tokenizeHtmlLine(line, state);
  }
  if (languageId === 'css') {
    return tokenizeCssLine(line, state);
  }

  const tokens: CodeToken[] = [];
  const push = createPush(tokens);

  // JSON fast-path highlighting (property keys, strings, numbers, booleans/null)
  if (languageId === 'json') {
    let i = 0;
    while (i < line.length) {
      if (state.inBlockComment) {
        const endIdx = line.indexOf('*/', i);
        if (endIdx >= 0) {
          push('comment', line.slice(i, endIdx + 2));
          state.inBlockComment = false;
          i = endIdx + 2;
        } else {
          push('comment', line.slice(i));
          break;
        }
        continue;
      }
      const ch = line[i];
      if (ch === '/' && line[i + 1] === '/') {
        push('comment', line.slice(i));
        break;
      }
      if (ch === '/' && line[i + 1] === '*') {
        const endIdx = line.indexOf('*/', i + 2);
        if (endIdx >= 0) {
          push('comment', line.slice(i, endIdx + 2));
          i = endIdx + 2;
        } else {
          push('comment', line.slice(i));
          state.inBlockComment = true;
          break;
        }
        continue;
      }
      if (ch === '"') {
        let j = i + 1;
        while (j < line.length) {
          if (line[j] === '\\') {
            j += 2;
            continue;
          }
          if (line[j] === '"') {
            j += 1;
            break;
          }
          j += 1;
        }
        const rest = line.slice(j).trimStart();
        push(rest.startsWith(':') ? 'property' : 'string', line.slice(i, j));
        i = j;
        continue;
      }
      if (/[0-9-]/.test(ch) && (ch !== '-' || /[0-9]/.test(line[i + 1] ?? ''))) {
        let j = i + 1;
        while (j < line.length && /[0-9.eE+-]/.test(line[j])) j += 1;
        push('number', line.slice(i, j));
        i = j;
        continue;
      }
      if (/[a-z]/.test(ch)) {
        let j = i + 1;
        while (j < line.length && /[a-z]/.test(line[j])) j += 1;
        const word = line.slice(i, j);
        push(
          word === 'true' || word === 'false' || word === 'null' ? 'keyword' : 'plain',
          word
        );
        i = j;
        continue;
      }
      push('plain', ch);
      i += 1;
    }
    return tokens;
  }

  // YAML / TOML key-value + comment highlighting
  if (languageId === 'yaml' || languageId === 'toml') {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) {
      return [{ type: 'comment', text: line }];
    }
    if (languageId === 'toml' && trimmed.startsWith('[')) {
      return [{ type: 'keyword', text: line }];
    }
    const sep = languageId === 'yaml' ? ':' : '=';
    const sepIdx = line.indexOf(sep);
    if (sepIdx > 0 && !line.slice(0, sepIdx).includes('"') && !line.slice(0, sepIdx).includes("'")) {
      push('property', line.slice(0, sepIdx));
      push('plain', sep);
      const rest = line.slice(sepIdx + 1);
      const hashIdx = rest.indexOf(' #');
      const valPart = hashIdx >= 0 ? rest.slice(0, hashIdx) : rest;
      const trimmedVal = valPart.trim();
      if (trimmedVal === 'true' || trimmedVal === 'false' || trimmedVal === 'null') {
        push('keyword', valPart);
      } else if (/^-?[0-9]+(\.[0-9]+)?$/.test(trimmedVal)) {
        push('number', valPart);
      } else {
        push('string', valPart);
      }
      if (hashIdx >= 0) {
        push('comment', rest.slice(hashIdx));
      }
      return tokens;
    }
  }

  const keywords = KEYWORD_SETS[languageId];
  const builtinTypes = BUILTIN_TYPE_SETS[languageId];
  const allowHashComment = HASH_COMMENT_LANGS.has(languageId);
  const allowSlashComment = SLASH_COMMENT_LANGS.has(languageId);
  const allowDashComment = languageId === 'sql';

  let i = 0;
  while (i < line.length) {
    // Active multi-line block comment continuation
    if (state.inBlockComment) {
      const endIdx = line.indexOf('*/', i);
      if (endIdx >= 0) {
        push('comment', line.slice(i, endIdx + 2));
        state.inBlockComment = false;
        i = endIdx + 2;
      } else {
        push('comment', line.slice(i));
        break;
      }
      continue;
    }

    // Active Python triple-quoted docstring/string continuation
    if (state.pythonTripleQuote) {
      const marker = state.pythonTripleQuote;
      const endIdx = line.indexOf(marker, i);
      if (endIdx >= 0) {
        push('string', line.slice(i, endIdx + 3));
        state.pythonTripleQuote = null;
        i = endIdx + 3;
      } else {
        push('string', line.slice(i));
        break;
      }
      continue;
    }

    const ch = line[i];

    // Comments
    if (allowSlashComment && ch === '/' && line[i + 1] === '/') {
      push('comment', line.slice(i));
      break;
    }
    if (allowSlashComment && ch === '/' && line[i + 1] === '*') {
      const endIdx = line.indexOf('*/', i + 2);
      if (endIdx >= 0) {
        push('comment', line.slice(i, endIdx + 2));
        i = endIdx + 2;
        continue;
      }
      push('comment', line.slice(i));
      state.inBlockComment = true;
      break;
    }
    if (allowHashComment && ch === '#') {
      push('comment', line.slice(i));
      break;
    }
    if (allowDashComment && ch === '-' && line[i + 1] === '-') {
      push('comment', line.slice(i));
      break;
    }

    // C/C++ preprocessor directives & Rust attributes
    if (languageId === 'c' && ch === '#' && line.slice(0, i).trim() === '') {
      let j = i + 1;
      while (j < line.length && /[a-zA-Z_]/.test(line[j])) j += 1;
      push('decorator', line.slice(i, j));
      i = j;
      continue;
    }
    if (languageId === 'rust' && ch === '#' && (line[i + 1] === '[' || line[i + 1] === '!')) {
      const closeIdx = line.indexOf(']', i + 2);
      if (closeIdx >= 0) {
        push('decorator', line.slice(i, closeIdx + 1));
        i = closeIdx + 1;
        continue;
      }
    }

    // Decorators / Annotations (@Component, @dataclass, @Override)
    if (
      (languageId === 'ts' || languageId === 'js' || languageId === 'python' || languageId === 'java' || languageId === 'swift') &&
      ch === '@' &&
      /[A-Za-z_]/.test(line[i + 1] ?? '')
    ) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_.]/.test(line[j])) j += 1;
      push('decorator', line.slice(i, j));
      i = j;
      continue;
    }

    // Shell variables ($HOME, ${PORT}) and CLI flags (--save-dev, -rf)
    if (languageId === 'shell') {
      if (ch === '$' && (line[i + 1] === '{' || /[A-Za-z0-9_?]/.test(line[i + 1] ?? ''))) {
        let j = i + 1;
        if (line[j] === '{') {
          const close = line.indexOf('}', j + 1);
          j = close >= 0 ? close + 1 : line.length;
        } else {
          while (j < line.length && /[A-Za-z0-9_]/.test(line[j])) j += 1;
        }
        push('decorator', line.slice(i, j));
        i = j;
        continue;
      }
      if (
        ch === '-' &&
        (i === 0 || /\s/.test(line[i - 1])) &&
        /[A-Za-z-]/.test(line[i + 1] ?? '')
      ) {
        let j = i + 1;
        while (j < line.length && /[A-Za-z0-9_-]/.test(line[j])) j += 1;
        push('property', line.slice(i, j));
        i = j;
        continue;
      }
    }

    // Python triple-quoted strings
    if (
      languageId === 'python' &&
      (line.startsWith('"""', i) || line.startsWith("'''", i))
    ) {
      const marker = line.slice(i, i + 3) as '"""' | "'''";
      const endIdx = line.indexOf(marker, i + 3);
      if (endIdx >= 0) {
        push('string', line.slice(i, endIdx + 3));
        i = endIdx + 3;
      } else {
        push('string', line.slice(i));
        state.pythonTripleQuote = marker;
        break;
      }
      continue;
    }

    // Strings
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === ch) {
          j += 1;
          break;
        }
        j += 1;
      }
      push('string', line.slice(i, j));
      i = j;
      continue;
    }

    // JSX tags in TS/JS (<Component, </div)
    if (
      (languageId === 'ts' || languageId === 'js') &&
      ch === '<' &&
      ((line[i + 1] === '/' && /[A-Za-z]/.test(line[i + 2] ?? '')) ||
        /[A-Za-z]/.test(line[i + 1] ?? ''))
    ) {
      const isClose = line[i + 1] === '/';
      let j = i + (isClose ? 2 : 1);
      while (j < line.length && /[A-Za-z0-9_.-]/.test(line[j])) j += 1;
      const nextCh = line[j] ?? '';
      if (nextCh === '' || /[\s/>]/.test(nextCh)) {
        push('plain', isClose ? '</' : '<');
        push('tag', line.slice(i + (isClose ? 2 : 1), j));
        i = j;
        continue;
      }
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z0-9_$]/.test(line[i - 1]))) {
      let j = i + 1;
      while (j < line.length && /[0-9a-fA-FxXoObB._]/.test(line[j])) j += 1;
      push('number', line.slice(i, j));
      i = j;
      continue;
    }

    // Identifiers, keywords, functions, types, properties
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_$]/.test(line[j])) j += 1;
      const word = line.slice(i, j);
      const nextChar = line[j] ?? '';
      const trimmedAfter = line.slice(j).trimStart();

      if (keywords?.has(word)) {
        push('keyword', word);
      } else if (builtinTypes?.has(word)) {
        push('type', word);
      } else if (nextChar === '(' || (languageId === 'rust' && nextChar === '!')) {
        push('function', word);
      } else if (/^[A-Z][A-Za-z0-9_]+$/.test(word) && word !== word.toUpperCase()) {
        push('type', word);
      } else if (
        (languageId === 'ts' || languageId === 'js') &&
        trimmedAfter.startsWith(':') &&
        !trimmedAfter.startsWith('::') &&
        line.slice(0, i).trim().length === 0
      ) {
        push('property', word);
      } else {
        push('plain', word);
      }
      i = j;
      continue;
    }

    push('plain', ch);
    i += 1;
  }

  return tokens;
}

/**
 * Stateful multi-line tokenizer that preserves block comments and docstrings
 * across lines while returning safe React-renderable plain text tokens.
 */
export function tokenizeCodeLines(lines: string[], languageId: string): CodeToken[][] {
  const state: BlockScanState = {
    inBlockComment: false,
    inHtmlComment: false,
    pythonTripleQuote: null,
  };
  return lines.map((line) => tokenizeLineWithState(line, languageId, state));
}

/**
 * Single-line tokenizer wrapper preserved for backward compatibility.
 */
export function tokenizeCodeLine(line: string, languageId: string): CodeToken[] {
  return tokenizeLineWithState(line, languageId, {
    inBlockComment: false,
    inHtmlComment: false,
    pythonTripleQuote: null,
  });
}
