import { describe, expect, it } from 'vitest';
import { preprocessDefines, tokenize } from '../src/engine/mcu/lexer';

describe('MCU C++/Arduino Lexer', () => {
  it('always ends the token stream with an EOF token', () => {
    expect(tokenize('')).toEqual([{ type: 'EOF', value: '', line: 1 }]);
  });

  it('tokenizes decimal, float, hex and binary numbers and strips type suffixes', () => {
    const tokens = tokenize('42 3.14 0xFF 0b101 100UL 2.5f');
    expect(tokens.slice(0, -1).map((t) => ({ type: t.type, value: t.value }))).toEqual([
      { type: 'NUMBER', value: '42' },
      { type: 'NUMBER', value: '3.14' },
      { type: 'NUMBER', value: '0xFF' },
      { type: 'NUMBER', value: '0b101' },
      { type: 'NUMBER', value: '100' },
      { type: 'NUMBER', value: '2.5' },
    ]);
    expect(tokens[tokens.length - 1]).toMatchObject({ type: 'EOF', value: '' });
  });

  it('distinguishes keywords from identifiers including stdint types like uint8_t', () => {
    const declTokens = tokenize('int x');
    expect(declTokens.map((t) => ({ type: t.type, value: t.value }))).toEqual([
      { type: 'KEYWORD', value: 'int' },
      { type: 'IDENT', value: 'x' },
      { type: 'EOF', value: '' },
    ]);

    const stdintTokens = tokenize('uint8_t');
    expect(stdintTokens.map((t) => ({ type: t.type, value: t.value }))).toEqual([
      { type: 'IDENT', value: 'uint8_t' },
      { type: 'EOF', value: '' },
    ]);
  });

  it('tokenizes two-character operators as single OP tokens and splits <<= into << and =', () => {
    const tokens = tokenize('a <<= 1; b >> 2; c != d && e || f; x++; y += 3;');
    const ops = tokens.filter((t) => t.type === 'OP').map((t) => t.value);
    // Current behavior: lexer checks 2-char then 1-char operators, so `<<=` is tokenized as `<<` followed by `=`
    expect(ops).toEqual(['<<', '=', '>>', '!=', '&&', '||', '++', '+=']);

    const shiftAssign = tokenize('a <<= 1;');
    expect(shiftAssign.map((t) => ({ type: t.type, value: t.value }))).toEqual([
      { type: 'IDENT', value: 'a' },
      { type: 'OP', value: '<<' },
      { type: 'OP', value: '=' },
      { type: 'NUMBER', value: '1' },
      { type: 'PUNCT', value: ';' },
      { type: 'EOF', value: '' },
    ]);
  });

  it('skips single-line and multi-line comments while preserving accurate token line numbers', () => {
    const source = [
      'int a = 1; // single-line comment',
      '/* multi-line comment',
      '   spanning line 3',
      '   closing on line 4 */ int b = 2;',
      'int c = 3;',
    ].join('\n');

    const tokens = tokenize(source);
    const identTokens = tokens.filter((t) => t.type === 'IDENT');
    expect(identTokens).toEqual([
      { type: 'IDENT', value: 'a', line: 1 },
      { type: 'IDENT', value: 'b', line: 4 },
      { type: 'IDENT', value: 'c', line: 5 },
    ]);
    expect(tokens[tokens.length - 1]).toEqual({ type: 'EOF', value: '', line: 5 });
  });

  it('parses string and char literals with escape sequences and throws on unclosed string', () => {
    const strTokens = tokenize('"a\\nb"');
    expect(strTokens[0]).toEqual({ type: 'STRING', value: 'a\nb', line: 1 });
    expect(strTokens[0].value).toContain('\n');
    expect(strTokens[0].value).toHaveLength(3);

    const charTokens = tokenize("'\\n'");
    expect(charTokens[0]).toEqual({ type: 'CHAR', value: '\n', line: 1 });

    expect(() => tokenize('"abc')).toThrowError(/^Linia 1:/);
  });

  it('preprocesses #define whole-word replacements, strips trailing comments and removes #include preserving line count', () => {
    const raw = [
      '#include <Servo.h>',
      '#define LED 13 // built-in LED pin',
      'int LED_PIN = LED;',
    ].join('\n');

    const processed = preprocessDefines(raw);
    const processedLines = processed.split('\n');

    expect(processedLines).toHaveLength(3);
    expect(processedLines[0]).toBe('');
    expect(processedLines[1]).toBe('');
    expect(processedLines[2]).toBe('int LED_PIN = 13;');
    expect(processed).not.toContain('#include');
    expect(processed).not.toContain('built-in');

    const tokens = tokenize(raw);
    expect(tokens.filter((t) => t.type !== 'EOF').every((t) => t.line === 3)).toBe(true);
  });
});
