import { describe, expect, it } from 'vitest';
import { Expr, parseArduinoCode, Stmt } from '../src/engine/mcu/parser';

function parseSingleExpr(exprSource: string): Expr {
  const ast = parseArduinoCode(`void setup() { ${exprSource}; }`);
  const stmt = ast.functions[0]?.body[0];
  if (!stmt || stmt.kind !== 'ExprStmt') {
    throw new Error(`Expected ExprStmt, got ${stmt?.kind ?? 'none'}`);
  }
  return stmt.expr;
}

function parseSingleStmt(stmtSource: string): Stmt {
  const ast = parseArduinoCode(`void setup() { ${stmtSource} }`);
  const stmt = ast.functions[0]?.body[0];
  if (!stmt) {
    throw new Error('Expected at least one statement in setup()');
  }
  return stmt;
}

describe('MCU C++/Arduino Parser', () => {
  it('parses global variable declaration alongside setup and loop functions', () => {
    const ast = parseArduinoCode('int a = 5; void setup() {} void loop() {}');

    expect(ast.globals).toHaveLength(1);
    expect(ast.globals[0]).toMatchObject({
      kind: 'VarDecl',
      varType: 'int',
      name: 'a',
      init: { kind: 'NumberLiteral', value: 5 },
    });

    expect(ast.functions).toHaveLength(2);
    expect(ast.functions[0]).toMatchObject({
      kind: 'FuncDecl',
      returnType: 'void',
      name: 'setup',
    });
    expect(ast.functions[1]).toMatchObject({
      kind: 'FuncDecl',
      returnType: 'void',
      name: 'loop',
    });
  });

  it('parses library object declarations and const stdint variable declarations', () => {
    const ast = parseArduinoCode(`
      Servo s;
      LiquidCrystal_I2C lcd(0x27, 16, 2);
      const uint8_t PIN = 9;
    `);

    expect(ast.globals).toHaveLength(3);
    expect(ast.globals[0]).toMatchObject({
      kind: 'VarDecl',
      varType: 'Servo',
      name: 's',
    });
    expect(ast.globals[1]).toMatchObject({
      kind: 'VarDecl',
      varType: 'LiquidCrystal_I2C',
      name: 'lcd',
    });
    expect(ast.globals[2]).toMatchObject({
      kind: 'VarDecl',
      varType: 'const uint8_t',
      name: 'PIN',
      init: { kind: 'NumberLiteral', value: 9 },
    });
  });

  it('parses comma-separated declarations into a DeclGroup with three VarDecl nodes', () => {
    const ast = parseArduinoCode('int r = 1, g, b = 3;');
    expect(ast.globals).toHaveLength(1);

    const group = ast.globals[0];
    expect(group.kind).toBe('DeclGroup');
    if (group.kind !== 'DeclGroup') return;

    expect(group.decls).toHaveLength(3);
    expect(group.decls[0]).toMatchObject({
      kind: 'VarDecl',
      varType: 'int',
      name: 'r',
      init: { kind: 'NumberLiteral', value: 1 },
    });
    expect(group.decls[1]).toMatchObject({
      kind: 'VarDecl',
      varType: 'int',
      name: 'g',
    });
    expect(group.decls[1].init).toBeUndefined();
    expect(group.decls[2]).toMatchObject({
      kind: 'VarDecl',
      varType: 'int',
      name: 'b',
      init: { kind: 'NumberLiteral', value: 3 },
    });
  });

  it('respects operator precedence for arithmetic, logical and bitwise shift expressions', () => {
    const assignExpr = parseSingleExpr('x = 1 + 2 * 3');
    expect(assignExpr).toMatchObject({
      kind: 'Assign',
      op: '=',
      target: { kind: 'Identifier', name: 'x' },
      value: {
        kind: 'Binary',
        op: '+',
        left: { kind: 'NumberLiteral', value: 1 },
        right: {
          kind: 'Binary',
          op: '*',
          left: { kind: 'NumberLiteral', value: 2 },
          right: { kind: 'NumberLiteral', value: 3 },
        },
      },
    });

    const logicalExpr = parseSingleExpr('a || b && c');
    expect(logicalExpr).toMatchObject({
      kind: 'Binary',
      op: '||',
      left: { kind: 'Identifier', name: 'a' },
      right: {
        kind: 'Binary',
        op: '&&',
        left: { kind: 'Identifier', name: 'b' },
        right: { kind: 'Identifier', name: 'c' },
      },
    });

    const shiftExpr = parseSingleExpr('1 << 2 + 1');
    expect(shiftExpr).toMatchObject({
      kind: 'Binary',
      op: '<<',
      left: { kind: 'NumberLiteral', value: 1 },
      right: {
        kind: 'Binary',
        op: '+',
        left: { kind: 'NumberLiteral', value: 2 },
        right: { kind: 'NumberLiteral', value: 1 },
      },
    });
  });

  it('parses C-style type casts and keeps parenthesized identifiers unwrapped', () => {
    const intCast = parseSingleExpr('(int)f');
    expect(intCast).toMatchObject({
      kind: 'Cast',
      type: 'int',
      expr: { kind: 'Identifier', name: 'f' },
    });

    const ulongCast = parseSingleExpr('(unsigned long)x');
    expect(ulongCast).toMatchObject({
      kind: 'Cast',
      type: 'unsigned long',
      expr: { kind: 'Identifier', name: 'x' },
    });

    const groupedIdent = parseSingleExpr('(x)');
    expect(groupedIdent).toMatchObject({
      kind: 'Identifier',
      name: 'x',
    });
  });

  it('sets isFloat: true on float literal 3.0 and not on integer literal 3', () => {
    const floatLit = parseSingleExpr('3.0');
    expect(floatLit.kind).toBe('NumberLiteral');
    if (floatLit.kind !== 'NumberLiteral') return;
    expect(floatLit.value).toBe(3);
    expect(floatLit.isFloat).toBe(true);

    const intLit = parseSingleExpr('3');
    expect(intLit.kind).toBe('NumberLiteral');
    if (intLit.kind !== 'NumberLiteral') return;
    expect(intLit.value).toBe(3);
    expect(intLit.isFloat).toBe(false);
  });

  it('parses switch with case/default, for with variable declaration init and do...while loops', () => {
    const switchStmt = parseSingleStmt(`
      switch (mode) {
        case 1:
          x = 10;
          break;
        default:
          x = 0;
          break;
      }
    `);
    expect(switchStmt.kind).toBe('Switch');
    if (switchStmt.kind !== 'Switch') return;
    expect(switchStmt.disc).toMatchObject({ kind: 'Identifier', name: 'mode' });
    expect(switchStmt.cases).toHaveLength(2);
    expect(switchStmt.cases[0].test).toMatchObject({ kind: 'NumberLiteral', value: 1 });
    expect(switchStmt.cases[0].body.map((s) => s.kind)).toEqual(['ExprStmt', 'Break']);
    expect(switchStmt.cases[1].test).toBeUndefined();
    expect(switchStmt.cases[1].body.map((s) => s.kind)).toEqual(['ExprStmt', 'Break']);

    const forStmt = parseSingleStmt('for (int i = 0; i < 5; i++) { sum += i; }');
    expect(forStmt.kind).toBe('For');
    if (forStmt.kind !== 'For') return;
    expect(forStmt.init).toMatchObject({ kind: 'VarDecl', varType: 'int', name: 'i' });
    expect(forStmt.cond).toMatchObject({ kind: 'Binary', op: '<' });
    expect(forStmt.update).toMatchObject({ kind: 'Unary', op: '++' });
    expect(forStmt.body.kind).toBe('Block');

    const doWhileStmt = parseSingleStmt('do { count++; } while (count < 3);');
    expect(doWhileStmt.kind).toBe('DoWhile');
    if (doWhileStmt.kind !== 'DoWhile') return;
    expect(doWhileStmt.body.kind).toBe('Block');
    expect(doWhileStmt.cond).toMatchObject({ kind: 'Binary', op: '<' });
  });

  it('throws syntax errors starting with Linia <n>: for missing semicolon and unexpected global token', () => {
    expect(() => parseArduinoCode('int a = 5 void setup(){}')).toThrowError(/^Linia 1:/);

    const badGlobalCode = ['int a = 5;', 'void setup() {}', '123;'].join('\n');
    expect(() => parseArduinoCode(badGlobalCode)).toThrowError(/^Linia 3:/);
  });
});
