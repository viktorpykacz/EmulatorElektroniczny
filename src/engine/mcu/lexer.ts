export type TokenType =
  | 'NUMBER'
  | 'STRING'
  | 'CHAR'
  | 'IDENT'
  | 'KEYWORD'
  | 'OP'
  | 'PUNCT'
  | 'EOF';

export interface Token {
  type: TokenType;
  value: string;
  line: number;
}

const KEYWORDS = new Set([
  'void',
  'int',
  'long',
  'short',
  'unsigned',
  'signed',
  'float',
  'double',
  'bool',
  'boolean',
  'char',
  'byte',
  'String',
  'const',
  'static',
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'default',
  'break',
  'continue',
  'return',
  'true',
  'false',
]);

const TWO_CHAR_OPS = new Set([
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '++',
  '--',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '<<',
  '>>',
  '&=',
  '|=',
  '^=',
]);

const ONE_CHAR_OPS = new Set([
  '+',
  '-',
  '*',
  '/',
  '%',
  '=',
  '<',
  '>',
  '!',
  '&',
  '|',
  '^',
  '~',
  '?',
  ':',
  '.',
]);

const PUNCT_CHARS = new Set(['(', ')', '{', '}', '[', ']', ';', ',']);

export function preprocessDefines(source: string): string {
  const defines = new Map<string, string>();
  const lines = source.split(/\r?\n/);
  const cleanedLines: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('#define ')) {
      const rest = trimmed.slice(8).trim();
      const match = /^([A-Za-z_][A-Za-z0-9_]*)\s+(.+)$/.exec(rest);
      if (match) {
        defines.set(match[1], match[2].replace(/\/\/.*$/, '').trim());
      }
      cleanedLines.push('');
    } else if (trimmed.startsWith('#include')) {
      cleanedLines.push('');
    } else {
      cleanedLines.push(rawLine);
    }
  }

  let result = cleanedLines.join('\n');
  for (const [key, val] of defines.entries()) {
    const regex = new RegExp(`\\b${key}\\b`, 'g');
    result = result.replace(regex, val);
  }
  return result;
}

export function tokenize(rawSource: string): Token[] {
  const source = preprocessDefines(rawSource);
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;

  while (i < source.length) {
    const ch = source[i];

    // Whitespace
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Single-line comment
    if (ch === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }

    // Multi-line comment
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }

    // String literal
    if (ch === '"') {
      let str = '';
      i++;
      while (i < source.length && source[i] !== '"') {
        if (source[i] === '\\' && i + 1 < source.length) {
          const next = source[i + 1];
          if (next === 'n') str += '\n';
          else if (next === 't') str += '\t';
          else str += next;
          i += 2;
        } else {
          if (source[i] === '\n') line++;
          str += source[i];
          i++;
        }
      }
      if (source[i] !== '"') {
        throw new Error(`Linia ${line}: Niezamknięty literał tekstowy (brak cudzysłowu ")`);
      }
      i++;
      tokens.push({ type: 'STRING', value: str, line });
      continue;
    }

    // Char literal
    if (ch === "'") {
      i++;
      let val = '';
      if (source[i] === '\\' && i + 1 < source.length) {
        val = source[i + 1] === 'n' ? '\n' : source[i + 1];
        i += 2;
      } else {
        val = source[i] ?? '';
        i++;
      }
      if (source[i] !== "'") {
        throw new Error(`Linia ${line}: Niezamknięty literał znakowy (brak apostrofu ')`);
      }
      i++;
      tokens.push({ type: 'CHAR', value: val, line });
      continue;
    }

    // Numbers (decimal, float, hex, binary)
    if (/[0-9]/.test(ch)) {
      let num = '';
      if (ch === '0' && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
        num += '0x';
        i += 2;
        while (i < source.length && /[0-9a-fA-F]/.test(source[i])) {
          num += source[i++];
        }
      } else if (ch === '0' && (source[i + 1] === 'b' || source[i + 1] === 'B')) {
        num += '0b';
        i += 2;
        while (i < source.length && /[01]/.test(source[i])) {
          num += source[i++];
        }
      } else {
        let hasDot = false;
        while (i < source.length && (/[0-9]/.test(source[i]) || (source[i] === '.' && !hasDot))) {
          if (source[i] === '.') hasDot = true;
          num += source[i++];
        }
        // Optional float/long suffix like 100UL or 3.14f
        while (i < source.length && /[uUlLfF]/.test(source[i])) {
          i++;
        }
      }
      tokens.push({ type: 'NUMBER', value: num, line });
      continue;
    }

    // Identifiers & Keywords
    if (/[A-Za-z_]/.test(ch)) {
      let id = '';
      while (i < source.length && /[A-Za-z0-9_]/.test(source[i])) {
        id += source[i++];
      }
      tokens.push({
        type: KEYWORDS.has(id) ? 'KEYWORD' : 'IDENT',
        value: id,
        line,
      });
      continue;
    }

    // Two-character operators
    // Three-character compound shifts first, so `<<=` is not split into `<<` and `=`
    const three = source.slice(i, i + 3);
    if (three === '<<=' || three === '>>=') {
      tokens.push({ type: 'OP', value: three, line });
      i += 3;
      continue;
    }

    const two = source.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ type: 'OP', value: two, line });
      i += 2;
      continue;
    }

    // Single-character operators
    if (ONE_CHAR_OPS.has(ch)) {
      tokens.push({ type: 'OP', value: ch, line });
      i++;
      continue;
    }

    // Punctuation
    if (PUNCT_CHARS.has(ch)) {
      tokens.push({ type: 'PUNCT', value: ch, line });
      i++;
      continue;
    }

    throw new Error(`Linia ${line}: Nierozpoznany znak '${ch}'`);
  }

  tokens.push({ type: 'EOF', value: '', line });
  return tokens;
}
