export type CodeTokenType =
  | 'plain'
  | 'comment'
  | 'string'
  | 'keyword'
  | 'number'
  | 'property'
  | 'type';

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
  yaml: { id: 'yaml', label: 'YAML' },
  yml: { id: 'yaml', label: 'YAML' },
  toml: { id: 'toml', label: 'TOML' },
  md: { id: 'markdown', label: 'Markdown' },
  mdx: { id: 'markdown', label: 'MDX' },
  sh: { id: 'shell', label: 'Shell' },
  bash: { id: 'shell', label: 'Bash' },
  zsh: { id: 'shell', label: 'Zsh' },
  css: { id: 'css', label: 'CSS' },
  scss: { id: 'css', label: 'SCSS' },
  html: { id: 'html', label: 'HTML' },
  htm: { id: 'html', label: 'HTML' },
  xml: { id: 'html', label: 'XML' },
  svg: { id: 'html', label: 'SVG (XML)' },
  sql: { id: 'sql', label: 'SQL' },
  c: { id: 'c', label: 'C' },
  h: { id: 'c', label: 'C Header' },
  cpp: { id: 'c', label: 'C++' },
  cc: { id: 'c', label: 'C++' },
  hpp: { id: 'c', label: 'C++ Header' },
  java: { id: 'java', label: 'Java' },
  kt: { id: 'java', label: 'Kotlin' },
  swift: { id: 'swift', label: 'Swift' },
  rb: { id: 'python', label: 'Ruby' },
  php: { id: 'js', label: 'PHP' },
  dockerfile: { id: 'shell', label: 'Dockerfile' },
  ini: { id: 'toml', label: 'INI' },
  env: { id: 'shell', label: 'Env' },
  txt: { id: 'text', label: 'Plain Text' },
};

const RASTER_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico']);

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
  'dockerfile': 8,
  'docker-compose.yml': 9,
  'docker-compose.yaml': 9,
  'compose.yml': 9,
  'compose.yaml': 9,
  'makefile': 10,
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
  'license': 20,
  'license.md': 20,
  'license.txt': 20,
  'contributing.md': 22,
  'changelog.md': 24,
  'security.md': 25,
  '.env.example': 26,
  'gemfile': 27,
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
    'async', 'await', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue',
    'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends', 'implements', 'interface',
    'type', 'enum', 'public', 'private', 'protected', 'readonly', 'as', 'in', 'of', 'typeof',
    'keyof', 'void', 'null', 'undefined', 'true', 'false', 'this', 'super', 'static',
  ]),
  js: new Set([
    'import', 'export', 'from', 'default', 'const', 'let', 'var', 'function', 'return',
    'async', 'await', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue',
    'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends', 'in', 'of', 'typeof',
    'void', 'null', 'undefined', 'true', 'false', 'this', 'super', 'static',
  ]),
  python: new Set([
    'import', 'from', 'as', 'def', 'class', 'return', 'yield', 'async', 'await', 'if',
    'elif', 'else', 'for', 'while', 'break', 'continue', 'pass', 'try', 'except', 'finally',
    'raise', 'with', 'lambda', 'and', 'or', 'not', 'in', 'is', 'None', 'True', 'False',
    'global', 'nonlocal', 'assert', 'del', 'match', 'case',
  ]),
  rust: new Set([
    'use', 'mod', 'pub', 'fn', 'let', 'mut', 'const', 'static', 'struct', 'enum', 'trait',
    'impl', 'for', 'in', 'while', 'loop', 'if', 'else', 'match', 'return', 'break',
    'continue', 'async', 'await', 'move', 'ref', 'where', 'type', 'crate', 'self', 'Self',
    'super', 'true', 'false', 'unsafe', 'extern', 'dyn', 'as',
  ]),
  go: new Set([
    'package', 'import', 'func', 'var', 'const', 'type', 'struct', 'interface', 'map',
    'chan', 'go', 'defer', 'return', 'if', 'else', 'for', 'range', 'switch', 'case',
    'default', 'select', 'break', 'continue', 'fallthrough', 'nil', 'true', 'false',
  ]),
  shell: new Set([
    'if', 'then', 'else', 'elif', 'fi', 'for', 'do', 'done', 'while', 'case', 'esac',
    'in', 'function', 'export', 'local', 'return', 'exit', 'set', 'echo', 'FROM', 'RUN',
    'COPY', 'WORKDIR', 'ENV', 'EXPOSE', 'CMD', 'ENTRYPOINT', 'ARG', 'ADD', 'USER',
  ]),
  sql: new Set([
    'SELECT', 'FROM', 'WHERE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'ON', 'AS',
    'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'INDEX',
    'ALTER', 'DROP', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'NOT', 'NULL', 'AND',
    'OR', 'ORDER', 'BY', 'GROUP', 'HAVING', 'LIMIT', 'OFFSET', 'DISTINCT', 'UNION',
    'select', 'from', 'where', 'join', 'on', 'as', 'insert', 'into', 'values', 'update',
    'set', 'delete', 'create', 'table', 'not', 'null', 'and', 'or', 'order', 'by', 'limit',
  ]),
  c: new Set([
    'include', 'define', 'ifdef', 'ifndef', 'endif', 'if', 'else', 'for', 'while', 'do',
    'switch', 'case', 'default', 'break', 'continue', 'return', 'struct', 'union', 'enum',
    'typedef', 'const', 'static', 'extern', 'void', 'int', 'char', 'float', 'double',
    'long', 'short', 'unsigned', 'signed', 'bool', 'true', 'false', 'NULL', 'nullptr',
    'class', 'public', 'private', 'protected', 'namespace', 'template', 'typename', 'auto',
    'virtual', 'override', 'new', 'delete', 'sizeof',
  ]),
  java: new Set([
    'package', 'import', 'public', 'private', 'protected', 'class', 'interface', 'enum',
    'extends', 'implements', 'static', 'final', 'abstract', 'void', 'return', 'if', 'else',
    'for', 'while', 'switch', 'case', 'break', 'continue', 'try', 'catch', 'finally',
    'throw', 'throws', 'new', 'this', 'super', 'null', 'true', 'false', 'val', 'var', 'fun',
  ]),
  swift: new Set([
    'import', 'let', 'var', 'func', 'class', 'struct', 'enum', 'protocol', 'extension',
    'return', 'if', 'else', 'guard', 'for', 'in', 'while', 'switch', 'case', 'default',
    'try', 'catch', 'throw', 'throws', 'async', 'await', 'public', 'private', 'internal',
    'nil', 'true', 'false', 'self', 'Self',
  ]),
};

const HASH_COMMENT_LANGS = new Set(['python', 'yaml', 'toml', 'shell']);
const SLASH_COMMENT_LANGS = new Set(['ts', 'js', 'rust', 'go', 'c', 'java', 'swift', 'css', 'json']);

/**
 * Lightweight, safe single-line tokenizer that returns plain text tokens
 * for React span rendering (never emits raw HTML).
 */
export function tokenizeCodeLine(line: string, languageId: string): CodeToken[] {
  if (!line) return [];
  if (languageId === 'text' || languageId === 'markdown' || languageId === 'image') {
    return [{ type: 'plain', text: line }];
  }

  // Cap per-line tokenization for minified files to guarantee instant rendering
  if (line.length > 600) {
    return [{ type: 'plain', text: line }];
  }

  const tokens: CodeToken[] = [];
  const push = (type: CodeTokenType, text: string) => {
    if (!text) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.type === type) {
      prev.text += text;
    } else {
      tokens.push({ type, text });
    }
  };

  // JSON fast-path highlighting (property keys, strings, numbers, booleans/null)
  if (languageId === 'json') {
    let i = 0;
    while (i < line.length) {
      const ch = line[i];
      if (ch === '/' && line[i + 1] === '/') {
        push('comment', line.slice(i));
        break;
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
      if (hashIdx >= 0) {
        push('string', rest.slice(0, hashIdx));
        push('comment', rest.slice(hashIdx));
      } else {
        push('string', rest);
      }
      return tokens;
    }
  }

  const keywords = KEYWORD_SETS[languageId];
  const allowHashComment = HASH_COMMENT_LANGS.has(languageId);
  const allowSlashComment = SLASH_COMMENT_LANGS.has(languageId);
  const allowDashComment = languageId === 'sql';

  let i = 0;
  while (i < line.length) {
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

    // HTML / XML tags
    if (languageId === 'html' && ch === '<') {
      const closeIdx = line.indexOf('>', i + 1);
      if (closeIdx >= 0) {
        push('keyword', line.slice(i, closeIdx + 1));
        i = closeIdx + 1;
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

    // Identifiers, keywords, PascalCase types
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_$]/.test(line[j])) j += 1;
      const word = line.slice(i, j);
      if (keywords?.has(word)) {
        push('keyword', word);
      } else if (/^[A-Z][A-Za-z0-9_]+$/.test(word) && word !== word.toUpperCase()) {
        push('type', word);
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
