import { Token, tokenize } from './lexer';

export type Expr =
  | { kind: 'NumberLiteral'; value: number; isFloat?: boolean; line: number }
  | { kind: 'StringLiteral'; value: string; line: number }
  | { kind: 'BoolLiteral'; value: boolean; line: number }
  | { kind: 'Identifier'; name: string; line: number }
  | { kind: 'ArrayLiteral'; elements: Expr[]; line: number }
  | { kind: 'Unary'; op: string; expr: Expr; prefix: boolean; line: number }
  | { kind: 'Binary'; op: string; left: Expr; right: Expr; line: number }
  | { kind: 'Assign'; op: string; target: Expr; value: Expr; line: number }
  | { kind: 'Ternary'; cond: Expr; thenExpr: Expr; elseExpr: Expr; line: number }
  | { kind: 'Call'; callee: Expr; args: Expr[]; line: number }
  | { kind: 'Member'; object: Expr; property: string; line: number }
  | { kind: 'Index'; object: Expr; index: Expr; line: number }
  | { kind: 'Cast'; type: string; expr: Expr; line: number };

export type Stmt =
  | { kind: 'Block'; body: Stmt[]; line: number }
  | VarDeclStmt
  | { kind: 'DeclGroup'; decls: VarDeclStmt[]; line: number }
  | { kind: 'ExprStmt'; expr: Expr; line: number }
  | { kind: 'If'; cond: Expr; thenBranch: Stmt; elseBranch?: Stmt; line: number }
  | { kind: 'While'; cond: Expr; body: Stmt; line: number }
  | { kind: 'DoWhile'; body: Stmt; cond: Expr; line: number }
  | { kind: 'For'; init?: Stmt; cond?: Expr; update?: Expr; body: Stmt; line: number }
  | { kind: 'Switch'; disc: Expr; cases: { test?: Expr; body: Stmt[] }[]; line: number }
  | { kind: 'Return'; value?: Expr; line: number }
  | { kind: 'Break'; line: number }
  | { kind: 'Continue'; line: number }
  | { kind: 'Empty'; line: number };

export interface VarDeclStmt {
  kind: 'VarDecl';
  varType: string;
  name: string;
  isArray: boolean;
  arraySize?: Expr;
  init?: Expr;
  line: number;
}

export interface FuncDecl {
  kind: 'FuncDecl';
  returnType: string;
  name: string;
  params: { type: string; name: string }[];
  body: Stmt[];
  line: number;
}

export interface ProgramAST {
  globals: Stmt[];
  functions: FuncDecl[];
}

const TYPE_KEYWORDS = new Set([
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
]);

// Type names from <stdint.h> and Arduino that the lexer reports as IDENT; they are allowed in casts like (uint8_t)x.
export const STDINT_TYPES = new Set([
  'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t', 'int8_t', 'int16_t', 'int32_t', 'int64_t', 'size_t', 'word',
]);

class Parser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private advance(): Token {
    const tok = this.tokens[this.pos];
    if (this.pos < this.tokens.length - 1) this.pos++;
    return tok;
  }

  private check(type: Token['type'], value?: string): boolean {
    const t = this.peek();
    if (t.type !== type) return false;
    if (value !== undefined && t.value !== value) return false;
    return true;
  }

  private match(type: Token['type'], value?: string): boolean {
    if (this.check(type, value)) {
      this.advance();
      return true;
    }
    return false;
  }

  private expect(type: Token['type'], value?: string, msg?: string): Token {
    if (this.check(type, value)) {
      return this.advance();
    }
    const t = this.peek();
    throw new Error(
      `Linia ${t.line}: ${msg ?? `Oczekiwano '${value ?? type}', otrzymano '${t.value || t.type}'`}`
    );
  }

  // `IDENT IDENT` (e.g. `uint8_t x`, `Servo myServo`, `LiquidCrystal_I2C lcd(...)`) is a declaration
  // with a type the lexer does not know as a keyword.
  private isIdentType(offset = 0): boolean {
    return this.peek(offset).type === 'IDENT' && this.peek(offset + 1).type === 'IDENT';
  }

  private isTypeStart(): boolean {
    const t = this.peek();
    return (t.type === 'KEYWORD' && TYPE_KEYWORDS.has(t.value)) || this.isIdentType();
  }

  private parseTypeName(): string {
    const parts: string[] = [];
    while (this.peek().type === 'KEYWORD' && TYPE_KEYWORDS.has(this.peek().value)) {
      parts.push(this.advance().value);
    }
    if (this.isIdentType()) {
      parts.push(this.advance().value);
    }
    return parts.join(' ');
  }

  parseProgram(): ProgramAST {
    const globals: Stmt[] = [];
    const functions: FuncDecl[] = [];

    while (!this.check('EOF')) {
      if (this.match('PUNCT', ';')) continue;
      if (this.isTypeStart()) {
        const line = this.peek().line;
        const typeName = this.parseTypeName();
        const nameTok = this.expect('IDENT', undefined, 'Oczekiwano nazwy funkcji lub zmiennej');

        if (this.check('PUNCT', '(') && this.isFunctionParamListAhead()) {
          this.advance();
          const params: { type: string; name: string }[] = [];
          if (!this.check('PUNCT', ')')) {
            do {
              const pType = this.parseTypeName();
              const pName = this.expect('IDENT', undefined, 'Oczekiwano nazwy parametru').value;
              if (this.match('PUNCT', '[')) {
                this.expect('PUNCT', ']');
              }
              params.push({ type: pType, name: pName });
            } while (this.match('PUNCT', ','));
          }
          this.expect('PUNCT', ')');
          if (this.match('PUNCT', ';')) {
            // Forward declaration - ignore
            continue;
          }
          const block = this.parseBlock();
          functions.push({
            kind: 'FuncDecl',
            returnType: typeName,
            name: nameTok.value,
            params,
            body: block.body,
            line,
          });
        } else {
          globals.push(this.finishVarDecl(typeName, nameTok.value, line));
        }
      } else {
        throw new Error(`Linia ${this.peek().line}: Nieoczekiwany token '${this.peek().value}' na poziomie globalnym`);
      }
    }

    return { globals, functions };
  }

  private isFunctionParamListAhead(): boolean {
    // After `(`: a function declaration has `)` or a parameter type; anything else is constructor arguments.
    const next = this.peek(1);
    if (next.type === 'PUNCT' && next.value === ')') return true;
    if (next.type === 'KEYWORD' && TYPE_KEYWORDS.has(next.value)) return true;
    return next.type === 'IDENT' && this.peek(2).type === 'IDENT';
  }

  private finishVarDecl(varType: string, name: string, line: number, expectSemicolon = true): Stmt {
    const decls = [this.finishSingleVarDecl(varType, name, line)];
    while (this.match('PUNCT', ',')) {
      const nextName = this.expect('IDENT', undefined, 'Oczekiwano nazwy zmiennej po przecinku').value;
      decls.push(this.finishSingleVarDecl(varType, nextName, line));
    }
    if (expectSemicolon) {
      this.expect('PUNCT', ';', `Oczekiwano średnika ';' po deklaracji '${name}'`);
    }
    return decls.length === 1 ? decls[0] : { kind: 'DeclGroup', decls, line };
  }

  private finishSingleVarDecl(varType: string, name: string, line: number): VarDeclStmt {
    let isArray = false;
    let arraySize: Expr | undefined;
    if (this.match('PUNCT', '[')) {
      isArray = true;
      if (!this.check('PUNCT', ']')) {
        arraySize = this.parseExpression();
      }
      this.expect('PUNCT', ']');
    }
    let init: Expr | undefined;
    if (this.match('OP', '=')) {
      if (this.check('PUNCT', '{')) {
        init = this.parseArrayLiteral();
      } else {
        init = this.parseTernary();
      }
    } else if (this.match('PUNCT', '(')) {
      // Constructor arguments, e.g. LiquidCrystal_I2C lcd(0x27, 16, 2); or int x(5);
      const ctorArgs: Expr[] = [];
      if (!this.check('PUNCT', ')')) {
        do {
          ctorArgs.push(this.parseTernary());
        } while (this.match('PUNCT', ','));
      }
      this.expect('PUNCT', ')');
      if (ctorArgs.length === 1 && !/[A-Z]/.test(varType[0] ?? '')) init = ctorArgs[0];
    }
    return { kind: 'VarDecl', varType, name, isArray, arraySize, init, line };
  }

  private parseArrayLiteral(): Expr {
    const line = this.peek().line;
    this.expect('PUNCT', '{');
    const elements: Expr[] = [];
    if (!this.check('PUNCT', '}')) {
      do {
        elements.push(this.parseExpression());
      } while (this.match('PUNCT', ','));
    }
    this.expect('PUNCT', '}');
    return { kind: 'ArrayLiteral', elements, line };
  }

  private parseBlock(): { kind: 'Block'; body: Stmt[]; line: number } {
    const line = this.peek().line;
    this.expect('PUNCT', '{');
    const body: Stmt[] = [];
    while (!this.check('PUNCT', '}') && !this.check('EOF')) {
      body.push(this.parseStatement());
    }
    this.expect('PUNCT', '}');
    return { kind: 'Block', body, line };
  }

  private parseStatement(): Stmt {
    const t = this.peek();

    if (this.match('PUNCT', ';')) {
      return { kind: 'Empty', line: t.line };
    }
    if (this.check('PUNCT', '{')) {
      return this.parseBlock();
    }
    if (this.match('KEYWORD', 'if')) {
      this.expect('PUNCT', '(');
      const cond = this.parseExpression();
      this.expect('PUNCT', ')');
      const thenBranch = this.parseStatement();
      let elseBranch: Stmt | undefined;
      if (this.match('KEYWORD', 'else')) {
        elseBranch = this.parseStatement();
      }
      return { kind: 'If', cond, thenBranch, elseBranch, line: t.line };
    }
    if (this.match('KEYWORD', 'while')) {
      this.expect('PUNCT', '(');
      const cond = this.parseExpression();
      this.expect('PUNCT', ')');
      const body = this.parseStatement();
      return { kind: 'While', cond, body, line: t.line };
    }
    if (this.match('KEYWORD', 'do')) {
      const body = this.parseStatement();
      this.expect('KEYWORD', 'while');
      this.expect('PUNCT', '(');
      const cond = this.parseExpression();
      this.expect('PUNCT', ')');
      this.expect('PUNCT', ';');
      return { kind: 'DoWhile', body, cond, line: t.line };
    }
    if (this.match('KEYWORD', 'for')) {
      this.expect('PUNCT', '(');
      let init: Stmt | undefined;
      if (!this.check('PUNCT', ';')) {
        if (this.isTypeStart()) {
          const vLine = this.peek().line;
          const vType = this.parseTypeName();
          const vName = this.expect('IDENT').value;
          init = this.finishVarDecl(vType, vName, vLine, false);
        } else {
          init = { kind: 'ExprStmt', expr: this.parseExpression(), line: this.peek().line };
        }
      }
      this.expect('PUNCT', ';');
      let cond: Expr | undefined;
      if (!this.check('PUNCT', ';')) {
        cond = this.parseExpression();
      }
      this.expect('PUNCT', ';');
      let update: Expr | undefined;
      if (!this.check('PUNCT', ')')) {
        update = this.parseExpression();
      }
      this.expect('PUNCT', ')');
      const body = this.parseStatement();
      return { kind: 'For', init, cond, update, body, line: t.line };
    }
    if (this.match('KEYWORD', 'switch')) {
      this.expect('PUNCT', '(');
      const disc = this.parseExpression();
      this.expect('PUNCT', ')');
      this.expect('PUNCT', '{');
      const cases: { test?: Expr; body: Stmt[] }[] = [];
      while (!this.check('PUNCT', '}') && !this.check('EOF')) {
        if (this.match('KEYWORD', 'case')) {
          const test = this.parseExpression();
          this.expect('OP', ':');
          const body: Stmt[] = [];
          while (!this.check('KEYWORD', 'case') && !this.check('KEYWORD', 'default') && !this.check('PUNCT', '}')) {
            body.push(this.parseStatement());
          }
          cases.push({ test, body });
        } else if (this.match('KEYWORD', 'default')) {
          this.expect('OP', ':');
          const body: Stmt[] = [];
          while (!this.check('KEYWORD', 'case') && !this.check('KEYWORD', 'default') && !this.check('PUNCT', '}')) {
            body.push(this.parseStatement());
          }
          cases.push({ body });
        } else {
          throw new Error(`Linia ${this.peek().line}: Oczekiwano 'case' lub 'default' w switch`);
        }
      }
      this.expect('PUNCT', '}');
      return { kind: 'Switch', disc, cases, line: t.line };
    }
    if (this.match('KEYWORD', 'return')) {
      let value: Expr | undefined;
      if (!this.check('PUNCT', ';')) {
        value = this.parseExpression();
      }
      this.expect('PUNCT', ';');
      return { kind: 'Return', value, line: t.line };
    }
    if (this.match('KEYWORD', 'break')) {
      this.expect('PUNCT', ';');
      return { kind: 'Break', line: t.line };
    }
    if (this.match('KEYWORD', 'continue')) {
      this.expect('PUNCT', ';');
      return { kind: 'Continue', line: t.line };
    }
    if (this.isTypeStart()) {
      const varType = this.parseTypeName();
      const nameTok = this.expect('IDENT', undefined, 'Oczekiwano nazwy zmiennej');
      return this.finishVarDecl(varType, nameTok.value, t.line);
    }

    const expr = this.parseExpression();
    this.expect('PUNCT', ';', `Oczekiwano średnika ';'`);
    return { kind: 'ExprStmt', expr, line: t.line };
  }

  private parseExpression(): Expr {
    return this.parseAssignment();
  }

  private parseAssignment(): Expr {
    const left = this.parseTernary();
    const t = this.peek();
    if (t.type === 'OP' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(t.value)) {
      this.advance();
      const right = this.parseAssignment();
      return { kind: 'Assign', op: t.value, target: left, value: right, line: t.line };
    }
    return left;
  }

  private parseTernary(): Expr {
    const cond = this.parseLogicalOr();
    if (this.match('OP', '?')) {
      const thenExpr = this.parseExpression();
      this.expect('OP', ':');
      const elseExpr = this.parseTernary();
      return { kind: 'Ternary', cond, thenExpr, elseExpr, line: cond.line };
    }
    return cond;
  }

  private parseLogicalOr(): Expr {
    let left = this.parseLogicalAnd();
    while (this.match('OP', '||')) {
      const right = this.parseLogicalAnd();
      left = { kind: 'Binary', op: '||', left, right, line: left.line };
    }
    return left;
  }

  private parseLogicalAnd(): Expr {
    let left = this.parseBitwiseOr();
    while (this.match('OP', '&&')) {
      const right = this.parseBitwiseOr();
      left = { kind: 'Binary', op: '&&', left, right, line: left.line };
    }
    return left;
  }

  private parseBitwiseOr(): Expr {
    let left = this.parseBitwiseXor();
    while (this.match('OP', '|')) {
      const right = this.parseBitwiseXor();
      left = { kind: 'Binary', op: '|', left, right, line: left.line };
    }
    return left;
  }

  private parseBitwiseXor(): Expr {
    let left = this.parseBitwiseAnd();
    while (this.match('OP', '^')) {
      const right = this.parseBitwiseAnd();
      left = { kind: 'Binary', op: '^', left, right, line: left.line };
    }
    return left;
  }

  private parseBitwiseAnd(): Expr {
    let left = this.parseEquality();
    while (this.match('OP', '&')) {
      const right = this.parseEquality();
      left = { kind: 'Binary', op: '&', left, right, line: left.line };
    }
    return left;
  }

  private parseEquality(): Expr {
    let left = this.parseRelational();
    while (this.check('OP', '==') || this.check('OP', '!=')) {
      const op = this.advance().value;
      const right = this.parseRelational();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseRelational(): Expr {
    let left = this.parseShift();
    while (['<', '<=', '>', '>='].includes(this.peek().value) && this.peek().type === 'OP') {
      const op = this.advance().value;
      const right = this.parseShift();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseShift(): Expr {
    let left = this.parseAdditive();
    while (this.check('OP', '<<') || this.check('OP', '>>')) {
      const op = this.advance().value;
      const right = this.parseAdditive();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while (this.check('OP', '+') || this.check('OP', '-')) {
      const op = this.advance().value;
      const right = this.parseMultiplicative();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    while (this.check('OP', '*') || this.check('OP', '/') || this.check('OP', '%')) {
      const op = this.advance().value;
      const right = this.parseUnary();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseUnary(): Expr {
    const t = this.peek();
    if (t.type === 'OP' && ['!', '-', '+', '~', '++', '--'].includes(t.value)) {
      this.advance();
      return { kind: 'Unary', op: t.value, expr: this.parseUnary(), prefix: true, line: t.line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match('PUNCT', '(')) {
        const args: Expr[] = [];
        if (!this.check('PUNCT', ')')) {
          do {
            args.push(this.parseExpression());
          } while (this.match('PUNCT', ','));
        }
        this.expect('PUNCT', ')');
        expr = { kind: 'Call', callee: expr, args, line: expr.line };
      } else if (this.match('OP', '.')) {
        const prop = this.expect('IDENT', undefined, 'Oczekiwano nazwy metody lub właściwości po kropce').value;
        expr = { kind: 'Member', object: expr, property: prop, line: expr.line };
      } else if (this.match('PUNCT', '[')) {
        const idx = this.parseExpression();
        this.expect('PUNCT', ']');
        expr = { kind: 'Index', object: expr, index: idx, line: expr.line };
      } else if (this.check('OP', '++') || this.check('OP', '--')) {
        const op = this.advance().value;
        expr = { kind: 'Unary', op, expr, prefix: false, line: expr.line };
      } else {
        break;
      }
    }
    return expr;
  }

  private isCastAhead(): boolean {
    // `(int)`, `(unsigned long)`, `(uint8_t)` – type names only, then `)`.
    let i = 1;
    let sawType = false;
    while (true) {
      const tok = this.peek(i);
      if (tok.type === 'KEYWORD' && TYPE_KEYWORDS.has(tok.value) && tok.value !== 'static') sawType = true;
      else if (tok.type === 'IDENT' && STDINT_TYPES.has(tok.value)) sawType = true;
      else return sawType && tok.type === 'PUNCT' && tok.value === ')';
      i++;
    }
  }

  private parsePrimary(): Expr {
    const t = this.peek();

    if (this.match('NUMBER')) {
      const val = t.value.startsWith('0x') || t.value.startsWith('0X')
        ? parseInt(t.value, 16)
        : t.value.startsWith('0b') || t.value.startsWith('0B')
        ? parseInt(t.value.slice(2), 2)
        : Number(t.value);
      return { kind: 'NumberLiteral', value: val, isFloat: t.value.includes('.'), line: t.line };
    }
    if (this.match('STRING')) {
      return { kind: 'StringLiteral', value: t.value, line: t.line };
    }
    if (this.match('CHAR')) {
      return { kind: 'NumberLiteral', value: t.value.charCodeAt(0) || 0, line: t.line };
    }
    if (this.match('KEYWORD', 'true')) {
      return { kind: 'BoolLiteral', value: true, line: t.line };
    }
    if (this.match('KEYWORD', 'false')) {
      return { kind: 'BoolLiteral', value: false, line: t.line };
    }
    if (this.match('IDENT')) {
      return { kind: 'Identifier', name: t.value, line: t.line };
    }
    // Support type-cast function style e.g. int(x) or float(x) or String(x)
    if (t.type === 'KEYWORD' && ['int', 'float', 'double', 'long', 'byte', 'String', 'bool'].includes(t.value)) {
      this.advance();
      return { kind: 'Identifier', name: t.value, line: t.line };
    }
    if (this.check('PUNCT', '(') && this.isCastAhead()) {
      this.advance();
      const parts: string[] = [];
      while (!this.check('PUNCT', ')')) parts.push(this.advance().value);
      this.advance();
      return { kind: 'Cast', type: parts.join(' '), expr: this.parseUnary(), line: t.line };
    }
    if (this.match('PUNCT', '(')) {
      const expr = this.parseExpression();
      this.expect('PUNCT', ')');
      return expr;
    }

    throw new Error(`Linia ${t.line}: Nieoczekiwany token '${t.value || t.type}' w wyrażeniu`);
  }
}

export function parseArduinoCode(source: string): ProgramAST {
  const tokens = tokenize(source);
  const parser = new Parser(tokens);
  return parser.parseProgram();
}
