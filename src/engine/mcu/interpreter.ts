import { McuBoardSpec } from './boards';
import { Expr, FuncDecl, parseArduinoCode, ProgramAST, Stmt, VarDeclStmt } from './parser';

export type PinMode = 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';

export interface McuHardwareState {
  pinModes: Record<number, PinMode>;
  pinOutputs: Record<number, number>; // 0..1 duty cycle (0 = LOW, 1 = HIGH, 0..1 = PWM)
  pinInputVoltages: Record<number, number>; // live voltage read from circuit solver
  ledcChannelToPin: Record<number, number>;
  pinTones: Record<number, number>; // pin -> frequency Hz (0 = off)
  servoPins: Record<string, number>; // object name -> pin
  servoAngles: Record<number, number>; // pin -> angle 0..180
  lcdLines: [string, string];
  lcdCursor: { col: number; row: number };
}

type RuntimeValue = number | string | boolean | RuntimeValue[];

type YieldSignal =
  | { type: 'step' }
  | { type: 'delay'; ms: number };

interface ControlSignal {
  type: 'normal' | 'return' | 'break' | 'continue';
  value?: RuntimeValue;
}

const FLOAT_FUNCS = new Set(['sqrt', 'pow', 'sin', 'cos', 'tan', 'atan', 'atan2', 'exp', 'log', 'fabs', 'float', 'double']);

function isFloatType(type: string | undefined): boolean {
  return !!type && /\b(float|double)\b/.test(type);
}

const wrapSigned = (n: number, bits: number) => (bits === 32 ? n | 0 : (n << (32 - bits)) >> (32 - bits));
const wrapUnsigned = (n: number, bits: number) => (bits === 32 ? n >>> 0 : n & ((1 << bits) - 1));

/** Bits of an integer type on the given board (`int` is 16-bit on AVR), or null when it is not wrapped. */
function integerBits(type: string, intBits: number): number | null {
  if (/\b(u?int64_t|long long)\b/.test(type)) return null;
  if (/\b(byte|u?int8_t)\b/.test(type) || /\bunsigned char\b/.test(type)) return 8;
  if (/\b(word|u?int16_t|short)\b/.test(type)) return 16;
  if (/\b(long|u?int32_t|size_t)\b/.test(type)) return 32;
  if (/\b(int|unsigned|signed)\b/.test(type)) return intBits;
  return null; // plain char: truncate only
}

// Arduino-like storage semantics: integer variables truncate and wrap at their width, bool stores true/false.
function coerceToType(type: string | undefined, value: RuntimeValue, intBits = 32): RuntimeValue {
  if (!type || Array.isArray(value) || typeof value === 'string') return value;
  if (/\bString\b/.test(type)) return String(value);
  if (/\b(bool|boolean)\b/.test(type)) return value !== 0 && value !== false;
  if (isFloatType(type)) return Number(value);
  if (!/\b(int|long|short|unsigned|signed|char|byte|word|u?int(8|16|32|64)_t|size_t)\b/.test(type)) return value;
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return 0;
  const bits = integerBits(type, intBits);
  if (bits === null) return n;
  const unsigned = /\b(unsigned|byte|word|uint\d+_t|size_t)\b/.test(type);
  return unsigned ? wrapUnsigned(n, bits) : wrapSigned(n, bits);
}

type Coerce = (type: string | undefined, value: RuntimeValue) => RuntimeValue;

class Scope {
  private vars = new Map<string, RuntimeValue>();
  private types = new Map<string, string>();
  readonly coerce: Coerce;
  constructor(private parent?: Scope, coerce?: Coerce) {
    this.coerce = coerce ?? parent?.coerce ?? coerceToType;
  }

  define(name: string, value: RuntimeValue, type?: string): void {
    if (type) this.types.set(name, type);
    this.vars.set(name, this.coerce(type, value));
  }

  typeOf(name: string): string | undefined {
    if (this.vars.has(name)) return this.types.get(name);
    return this.parent?.typeOf(name);
  }

  get(name: string): RuntimeValue {
    if (this.vars.has(name)) return this.vars.get(name)!;
    if (this.parent) return this.parent.get(name);
    throw new Error(`Niezadeklarowana zmienna '${name}'`);
  }

  has(name: string): boolean {
    if (this.vars.has(name)) return true;
    return this.parent ? this.parent.has(name) : false;
  }

  set(name: string, value: RuntimeValue): void {
    if (this.vars.has(name)) {
      this.vars.set(name, this.coerce(this.types.get(name), value));
      return;
    }
    if (this.parent && this.parent.has(name)) {
      this.parent.set(name, value);
      return;
    }
    throw new Error(`Niezadeklarowana zmienna '${name}'`);
  }

  entries(): [string, RuntimeValue][] {
    return Array.from(this.vars.entries());
  }
}

export class McuVirtualMachine {
  public readonly spec: McuBoardSpec;
  public readonly hw: McuHardwareState;
  public error: string | null = null;
  public serialBuffer = '';
  public serialInputQueue: string[] = [];

  private ast: ProgramAST | null = null;
  private globalScope: Scope;
  private functions = new Map<string, FuncDecl>();
  private runner: Generator<YieldSignal, void, void> | null = null;
  private wakeUpTimeMs = 0;
  private currentTimeMs = 0;
  private onSerialLine: (line: string) => void;
  private objectTypes = new Map<string, 'servo' | 'lcd'>();
  private toneEndMs = new Map<number, number>();

  constructor(spec: McuBoardSpec, code: string, onSerialLine: (line: string) => void) {
    this.spec = spec;
    this.onSerialLine = onSerialLine;
    this.hw = {
      pinModes: {},
      pinOutputs: {},
      pinInputVoltages: {},
      ledcChannelToPin: {},
      pinTones: {},
      servoPins: {},
      servoAngles: {},
      lcdLines: ['                ', '                '],
      lcdCursor: { col: 0, row: 0 },
    };
    this.globalScope = new Scope(undefined, (type, value) => coerceToType(type, value, spec.intBits));
    this.initConstants();

    try {
      this.ast = parseArduinoCode(code);
      for (const fn of this.ast.functions) {
        this.functions.set(fn.name, fn);
      }
      this.runner = this.mainLoop();
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  private initConstants(): void {
    this.globalScope.define('HIGH', 1);
    this.globalScope.define('LOW', 0);
    this.globalScope.define('INPUT', 0);
    this.globalScope.define('OUTPUT', 1);
    this.globalScope.define('INPUT_PULLUP', 2);
    this.globalScope.define('PI', Math.PI, 'double');
    this.globalScope.define('DEC', 10);
    this.globalScope.define('HEX', 16);
    this.globalScope.define('OCT', 8);
    this.globalScope.define('BIN', 2);

    for (const [alias, num] of Object.entries(this.spec.pinAliases)) {
      this.globalScope.define(alias, num);
    }
  }

  public setPinVoltage(gpio: number, voltage: number): void {
    this.hw.pinInputVoltages[gpio] = voltage;
  }

  public pushSerialInput(text: string): void {
    for (const ch of text) {
      this.serialInputQueue.push(ch);
    }
  }

  public getUserVariables(): Record<string, string> {
    const reserved = new Set([
      'HIGH',
      'LOW',
      'INPUT',
      'OUTPUT',
      'INPUT_PULLUP',
      'PI',
      'DEC',
      'HEX',
      'OCT',
      'BIN',
      ...Object.keys(this.spec.pinAliases),
    ]);
    const out: Record<string, string> = {};
    for (const [k, v] of this.globalScope.entries()) {
      if (reserved.has(k)) continue;
      if (Array.isArray(v)) {
        out[k] = `[${v.slice(0, 6).join(', ')}${v.length > 6 ? ', ...' : ''}]`;
      } else {
        out[k] = String(v);
      }
    }
    return out;
  }

  public step(nowMs: number, maxOps = 1500): void {
    this.currentTimeMs = nowMs;
    for (const [pin, endMs] of this.toneEndMs) {
      if (nowMs >= endMs) {
        this.toneEndMs.delete(pin);
        this.hw.pinTones[pin] = 0;
        this.hw.pinOutputs[pin] = 0;
      }
    }
    if (this.error || !this.runner) return;
    if (nowMs < this.wakeUpTimeMs) return;

    let ops = 0;
    try {
      while (ops < maxOps) {
        const res = this.runner.next();
        if (res.done) {
          this.runner = null;
          return;
        }
        const sig = res.value;
        if (sig.type === 'delay') {
          this.wakeUpTimeMs = nowMs + Math.max(0, sig.ms);
          return;
        }
        ops++;
      }
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
      this.runner = null;
    }
  }

  private *mainLoop(): Generator<YieldSignal, void, void> {
    if (!this.ast) return;
    // Initialize global variables
    for (const stmt of this.ast.globals) {
      yield* this.execStmt(stmt, this.globalScope);
    }
    // Run setup() once
    const setupFn = this.functions.get('setup');
    if (setupFn) {
      yield* this.callUserFunc(setupFn, []);
    }
    // Run loop() repeatedly
    const loopFn = this.functions.get('loop');
    if (loopFn) {
      while (true) {
        yield* this.callUserFunc(loopFn, []);
        yield { type: 'step' };
      }
    }
  }

  private *callUserFunc(fn: FuncDecl, args: RuntimeValue[]): Generator<YieldSignal, RuntimeValue, void> {
    const scope = new Scope(this.globalScope);
    for (let i = 0; i < fn.params.length; i++) {
      scope.define(fn.params[i].name, args[i] ?? 0, fn.params[i].type);
    }
    for (const stmt of fn.body) {
      const ctrl = yield* this.execStmt(stmt, scope);
      if (ctrl.type === 'return') {
        return scope.coerce(fn.returnType, ctrl.value ?? 0);
      }
    }
    return 0;
  }

  private *execStmt(stmt: Stmt, scope: Scope): Generator<YieldSignal, ControlSignal, void> {
    yield { type: 'step' };

    switch (stmt.kind) {
      case 'Empty':
        return { type: 'normal' };

      case 'Block': {
        const inner = new Scope(scope);
        for (const s of stmt.body) {
          const ctrl = yield* this.execStmt(s, inner);
          if (ctrl.type !== 'normal') return ctrl;
        }
        return { type: 'normal' };
      }

      case 'VarDecl':
        yield* this.execVarDecl(stmt, scope);
        return { type: 'normal' };

      case 'DeclGroup':
        for (const d of stmt.decls) {
          yield* this.execVarDecl(d, scope);
        }
        return { type: 'normal' };

      case 'ExprStmt':
        yield* this.evalExpr(stmt.expr, scope);
        return { type: 'normal' };

      case 'If': {
        const cond = yield* this.evalExpr(stmt.cond, scope);
        if (this.isTruthy(cond)) {
          return yield* this.execStmt(stmt.thenBranch, scope);
        } else if (stmt.elseBranch) {
          return yield* this.execStmt(stmt.elseBranch, scope);
        }
        return { type: 'normal' };
      }

      case 'While': {
        while (this.isTruthy(yield* this.evalExpr(stmt.cond, scope))) {
          const ctrl = yield* this.execStmt(stmt.body, scope);
          if (ctrl.type === 'break') break;
          if (ctrl.type === 'return') return ctrl;
        }
        return { type: 'normal' };
      }

      case 'DoWhile': {
        do {
          const ctrl = yield* this.execStmt(stmt.body, scope);
          if (ctrl.type === 'break') break;
          if (ctrl.type === 'return') return ctrl;
        } while (this.isTruthy(yield* this.evalExpr(stmt.cond, scope)));
        return { type: 'normal' };
      }

      case 'For': {
        const forScope = new Scope(scope);
        if (stmt.init) {
          yield* this.execStmt(stmt.init, forScope);
        }
        while (true) {
          if (stmt.cond) {
            const c = yield* this.evalExpr(stmt.cond, forScope);
            if (!this.isTruthy(c)) break;
          }
          const ctrl = yield* this.execStmt(stmt.body, forScope);
          if (ctrl.type === 'break') break;
          if (ctrl.type === 'return') return ctrl;
          if (stmt.update) {
            yield* this.evalExpr(stmt.update, forScope);
          }
        }
        return { type: 'normal' };
      }

      case 'Switch': {
        const disc = yield* this.evalExpr(stmt.disc, scope);
        let matched = false;
        for (const c of stmt.cases) {
          if (!matched) {
            if (!c.test) {
              matched = true;
            } else {
              const tv = yield* this.evalExpr(c.test, scope);
              if (tv === disc) matched = true;
            }
          }
          if (matched) {
            for (const s of c.body) {
              const ctrl = yield* this.execStmt(s, scope);
              if (ctrl.type === 'break') return { type: 'normal' };
              // return and continue (of an enclosing loop) leave the switch
              if (ctrl.type !== 'normal') return ctrl;
            }
          }
        }
        return { type: 'normal' };
      }

      case 'Return': {
        const val = stmt.value ? yield* this.evalExpr(stmt.value, scope) : 0;
        return { type: 'return', value: val };
      }

      case 'Break':
        return { type: 'break' };

      case 'Continue':
        return { type: 'continue' };
    }
  }

  private *execVarDecl(stmt: VarDeclStmt, scope: Scope): Generator<YieldSignal, void, void> {
    const lowerType = stmt.varType.toLowerCase();
    if (lowerType.includes('servo')) this.objectTypes.set(stmt.name, 'servo');
    else if (lowerType.includes('liquidcrystal')) this.objectTypes.set(stmt.name, 'lcd');

    let val: RuntimeValue = stmt.varType.includes('String') ? '' : 0;
    if (stmt.isArray) {
      if (stmt.init) {
        val = yield* this.evalExpr(stmt.init, scope);
        if (typeof val === 'string') {
          // char text[] = "abc"; -> character codes
          val = Array.from(val, (ch) => ch.charCodeAt(0));
        } else if (Array.isArray(val)) {
          val = val.map((v) => scope.coerce(stmt.varType, v));
        }
      } else {
        const size = stmt.arraySize ? Number(yield* this.evalExpr(stmt.arraySize, scope)) : 0;
        val = new Array(Math.max(0, Math.min(256, size))).fill(0);
      }
    } else if (stmt.init) {
      val = yield* this.evalExpr(stmt.init, scope);
    }
    scope.define(stmt.name, val, stmt.varType);
  }

  /** Static type of an expression, enough to choose C integer division and Serial.print formatting. */
  private isFloatExpr(expr: Expr, scope: Scope): boolean {
    switch (expr.kind) {
      case 'NumberLiteral':
        return !!expr.isFloat;
      case 'Identifier':
        return isFloatType(scope.has(expr.name) ? scope.typeOf(expr.name) : undefined);
      case 'Cast':
        return isFloatType(expr.type);
      case 'Index':
        return expr.object.kind === 'Identifier' && isFloatType(scope.typeOf(expr.object.name));
      case 'Unary':
        return expr.op !== '!' && expr.op !== '~' && this.isFloatExpr(expr.expr, scope);
      case 'Binary':
        return ['+', '-', '*', '/', '%'].includes(expr.op) &&
          (this.isFloatExpr(expr.left, scope) || this.isFloatExpr(expr.right, scope));
      case 'Ternary':
        return this.isFloatExpr(expr.thenExpr, scope) || this.isFloatExpr(expr.elseExpr, scope);
      case 'Assign':
        return this.isFloatExpr(expr.target, scope);
      case 'Call': {
        if (expr.callee.kind === 'Member') return ['toFloat', 'toDouble', 'parseFloat'].includes(expr.callee.property);
        if (expr.callee.kind !== 'Identifier') return false;
        if (FLOAT_FUNCS.has(expr.callee.name)) return true;
        return isFloatType(this.functions.get(expr.callee.name)?.returnType);
      }
      default:
        return false;
    }
  }

  private isCharExpr(expr: Expr, scope: Scope): boolean {
    if (expr.kind === 'Identifier') return /^(const )?char$/.test(scope.typeOf(expr.name) ?? '');
    if (expr.kind === 'Index' && expr.object.kind === 'Identifier') {
      return /\bchar\b/.test(scope.typeOf(expr.object.name) ?? '');
    }
    if (expr.kind === 'Cast') return expr.type === 'char';
    return false;
  }

  /** Text that Serial.print / lcd.print would output for a value (Arduino Print semantics). */
  private formatPrint(value: RuntimeValue | undefined, expr: Expr | undefined, format: RuntimeValue | undefined, scope: Scope): string {
    if (value === undefined) return '';
    if (typeof value === 'boolean') return value ? '1' : '0';
    if (Array.isArray(value)) {
      // char array printed as text
      return value.map((v) => String.fromCharCode(Number(v))).join('').replace(/\0.*$/, '');
    }
    if (typeof value !== 'number') return String(value);
    if (expr && this.isCharExpr(expr, scope) && format === undefined) return String.fromCharCode(value);
    const isFloat = (expr && this.isFloatExpr(expr, scope)) || !Number.isInteger(value);
    if (isFloat) {
      const digits = format === undefined ? 2 : Math.max(0, Math.min(10, Math.trunc(Number(format))));
      return value.toFixed(digits);
    }
    const base = Math.trunc(Number(format ?? 10));
    if (base === 16 || base === 8 || base === 2) {
      return (value >>> 0).toString(base).toUpperCase();
    }
    return String(value);
  }

  private *evalExpr(expr: Expr, scope: Scope): Generator<YieldSignal, RuntimeValue, void> {
    switch (expr.kind) {
      case 'Cast':
        return scope.coerce(expr.type, yield* this.evalExpr(expr.expr, scope));
      case 'NumberLiteral':
        return expr.value;
      case 'StringLiteral':
        return expr.value;
      case 'BoolLiteral':
        return expr.value;
      case 'Identifier':
        return scope.get(expr.name);
      case 'ArrayLiteral': {
        const arr: RuntimeValue[] = [];
        for (const el of expr.elements) {
          arr.push(yield* this.evalExpr(el, scope));
        }
        return arr;
      }
      case 'Unary': {
        if (expr.op === '++' || expr.op === '--') {
          const delta = expr.op === '++' ? 1 : -1;
          const cur = Number(yield* this.evalExpr(expr.expr, scope));
          const next = cur + delta;
          yield* this.assignTarget(expr.expr, next, scope);
          return expr.prefix ? next : cur;
        }
        const val = yield* this.evalExpr(expr.expr, scope);
        if (expr.op === '!') return !this.isTruthy(val);
        if (expr.op === '-') return -Number(val);
        if (expr.op === '+') return +Number(val);
        if (expr.op === '~') return ~Math.trunc(Number(val));
        return val;
      }
      case 'Binary': {
        if (expr.op === '&&') {
          const l = yield* this.evalExpr(expr.left, scope);
          if (!this.isTruthy(l)) return false;
          return this.isTruthy(yield* this.evalExpr(expr.right, scope));
        }
        if (expr.op === '||') {
          const l = yield* this.evalExpr(expr.left, scope);
          if (this.isTruthy(l)) return true;
          return this.isTruthy(yield* this.evalExpr(expr.right, scope));
        }
        const l = yield* this.evalExpr(expr.left, scope);
        const r = yield* this.evalExpr(expr.right, scope);
        switch (expr.op) {
          case '+':
            return typeof l === 'string' || typeof r === 'string'
              ? String(l) + String(r)
              : Number(l) + Number(r);
          case '-':
            return Number(l) - Number(r);
          case '*':
            return Number(l) * Number(r);
          case '/': {
            if (Number(r) === 0) return 0;
            const q = Number(l) / Number(r);
            // C/C++: int / int truncates toward zero
            const intDiv = Number.isInteger(Number(l)) && Number.isInteger(Number(r)) &&
              !this.isFloatExpr(expr.left, scope) && !this.isFloatExpr(expr.right, scope);
            return intDiv ? Math.trunc(q) : q;
          }
          case '%':
            return Number(r) === 0 ? 0 : Number(l) % Number(r);
          case '==':
            return l == r;
          case '!=':
            return l != r;
          case '<':
            return Number(l) < Number(r);
          case '<=':
            return Number(l) <= Number(r);
          case '>':
            return Number(l) > Number(r);
          case '>=':
            return Number(l) >= Number(r);
          case '&':
            return Math.trunc(Number(l)) & Math.trunc(Number(r));
          case '|':
            return Math.trunc(Number(l)) | Math.trunc(Number(r));
          case '^':
            return Math.trunc(Number(l)) ^ Math.trunc(Number(r));
          case '<<':
            return Math.trunc(Number(l)) << Math.trunc(Number(r));
          case '>>':
            return Math.trunc(Number(l)) >> Math.trunc(Number(r));
          default:
            return 0;
        }
      }
      case 'Ternary': {
        const c = yield* this.evalExpr(expr.cond, scope);
        return this.isTruthy(c)
          ? yield* this.evalExpr(expr.thenExpr, scope)
          : yield* this.evalExpr(expr.elseExpr, scope);
      }
      case 'Assign': {
        const rhs = yield* this.evalExpr(expr.value, scope);
        let finalVal: RuntimeValue = rhs;
        if (expr.op !== '=') {
          const cur = yield* this.evalExpr(expr.target, scope);
          if (expr.op === '+=') {
            finalVal = typeof cur === 'string' || typeof rhs === 'string'
              ? String(cur) + String(rhs)
              : Number(cur) + Number(rhs);
          } else if (expr.op === '-=') finalVal = Number(cur) - Number(rhs);
          else if (expr.op === '*=') finalVal = Number(cur) * Number(rhs);
          else if (expr.op === '/=') finalVal = Number(rhs) === 0 ? 0 : Number(cur) / Number(rhs);
          else if (expr.op === '%=') finalVal = Number(rhs) === 0 ? 0 : Number(cur) % Number(rhs);
          else if (expr.op === '&=') finalVal = Math.trunc(Number(cur)) & Math.trunc(Number(rhs));
          else if (expr.op === '|=') finalVal = Math.trunc(Number(cur)) | Math.trunc(Number(rhs));
          else if (expr.op === '^=') finalVal = Math.trunc(Number(cur)) ^ Math.trunc(Number(rhs));
          else if (expr.op === '<<=') finalVal = Math.trunc(Number(cur)) << Math.trunc(Number(rhs));
          else if (expr.op === '>>=') finalVal = Math.trunc(Number(cur)) >> Math.trunc(Number(rhs));
        }
        yield* this.assignTarget(expr.target, finalVal, scope);
        return finalVal;
      }
      case 'Index': {
        const obj = yield* this.evalExpr(expr.object, scope);
        const idx = Math.trunc(Number(yield* this.evalExpr(expr.index, scope)));
        if (Array.isArray(obj)) return obj[idx] ?? 0;
        if (typeof obj === 'string') return obj.charCodeAt(idx) || 0;
        return 0;
      }
      case 'Member': {
        if (expr.object.kind === 'Identifier' && expr.object.name === 'Serial') {
          return `Serial.${expr.property}`;
        }
        const obj = yield* this.evalExpr(expr.object, scope);
        if (typeof obj === 'string' && expr.property === 'length') return obj.length;
        return 0;
      }
      case 'Call': {
        const args: RuntimeValue[] = [];
        for (const a of expr.args) {
          args.push(yield* this.evalExpr(a, scope));
        }

        // Member call e.g. Serial.println(...), lcd.print(...), servo.write(...)
        if (expr.callee.kind === 'Member') {
          if (expr.callee.object.kind === 'Identifier') {
            const objName = expr.callee.object.name;
            const prop = expr.callee.property;
            const declared = this.objectTypes.get(objName);
            const text = () => this.formatPrint(args[0], expr.args[0], args[1], scope);
            if (objName === 'Serial') {
              return this.callSerial(prop, args, text);
            }
            if (declared === 'lcd' || (!declared && (objName === 'lcd' || objName === 'LCD'))) {
              return this.callLcd(prop, args, text);
            }
            if (declared === 'servo' || (!declared && objName.toLowerCase().includes('servo'))) {
              return this.callServo(objName, prop, args);
            }
          }
          const targetObj = yield* this.evalExpr(expr.callee.object, scope);
          if (typeof targetObj === 'string') {
            const result = this.callStringMethod(targetObj, expr.callee.property, args);
            if (result.mutated !== undefined) {
              // trim(), toUpperCase(), replace()… change the String in place, as in Arduino
              if (expr.callee.object.kind === 'Identifier') {
                yield* this.assignTarget(expr.callee.object, result.mutated, scope);
              }
              return 0;
            }
            return result.value;
          }
          return 0;
        }

        if (expr.callee.kind === 'Identifier') {
          const name = expr.callee.name;
          // Built-in Arduino / ESP32 functions
          const builtIn = yield* this.callBuiltIn(name, args);
          if (builtIn !== undefined) return builtIn;

          const userFn = this.functions.get(name);
          if (userFn) {
            return yield* this.callUserFunc(userFn, args);
          }
          throw new Error(`Linia ${expr.line}: Nieznana funkcja '${name}'`);
        }

        throw new Error(`Linia ${expr.line}: Nieprawidłowe wywołanie funkcji`);
      }
    }
  }

  private *assignTarget(target: Expr, value: RuntimeValue, scope: Scope): Generator<YieldSignal, void, void> {
    if (target.kind === 'Identifier') {
      scope.set(target.name, value);
    } else if (target.kind === 'Index') {
      const obj = yield* this.evalExpr(target.object, scope);
      const idx = Math.trunc(Number(yield* this.evalExpr(target.index, scope)));
      if (Array.isArray(obj) && idx >= 0 && idx < 256) {
        const elemType = target.object.kind === 'Identifier' ? scope.typeOf(target.object.name) : undefined;
        obj[idx] = scope.coerce(elemType, value);
      }
    }
  }

  private callStringMethod(text: string, method: string, args: RuntimeValue[]): { value: RuntimeValue; mutated?: string } {
    // Arduino accepts both String and char arguments; a char literal is a number in the AST
    const str = (v: RuntimeValue | undefined): string =>
      typeof v === 'number' ? String.fromCharCode(v) : v === undefined ? '' : String(v);
    const num = (v: RuntimeValue | undefined, fallback: number): number =>
      v === undefined ? fallback : Math.trunc(Number(v));
    switch (method) {
      case 'length':
        return { value: text.length };
      case 'toInt':
        return { value: parseInt(text, 10) || 0 };
      case 'toFloat':
      case 'toDouble':
        return { value: parseFloat(text) || 0 };
      case 'indexOf':
        return { value: text.indexOf(str(args[0]), num(args[1], 0)) };
      case 'lastIndexOf':
        return { value: args[1] === undefined ? text.lastIndexOf(str(args[0])) : text.lastIndexOf(str(args[0]), num(args[1], 0)) };
      case 'substring': {
        const from = Math.max(0, num(args[0], 0));
        const to = args[1] === undefined ? text.length : Math.max(0, num(args[1], text.length));
        return { value: text.substring(from, to) };
      }
      case 'charAt': {
        const i = num(args[0], 0);
        return { value: i >= 0 && i < text.length ? text.charCodeAt(i) : 0 };
      }
      case 'startsWith':
        return { value: text.startsWith(str(args[0])) };
      case 'endsWith':
        return { value: text.endsWith(str(args[0])) };
      case 'equals':
        return { value: text === str(args[0]) };
      case 'equalsIgnoreCase':
        return { value: text.toLowerCase() === str(args[0]).toLowerCase() };
      case 'compareTo': {
        const other = str(args[0]);
        return { value: text < other ? -1 : text > other ? 1 : 0 };
      }
      case 'trim':
        return { value: 0, mutated: text.trim() };
      case 'toUpperCase':
        return { value: 0, mutated: text.toUpperCase() };
      case 'toLowerCase':
        return { value: 0, mutated: text.toLowerCase() };
      case 'replace':
        return { value: 0, mutated: text.split(str(args[0])).join(str(args[1])) };
      default:
        return { value: 0 };
    }
  }

  /** Non-blocking Stream.parseInt/parseFloat: skip leading junk, read the number, leave the terminator queued. */
  private parseSerialNumber(allowDot: boolean): number {
    const q = this.serialInputQueue;
    const isStart = (ch: string) => /[0-9-]/.test(ch) || (allowDot && ch === '.');
    while (q.length > 0 && !isStart(q[0])) q.shift();
    let text = '';
    let sawDot = false;
    if (q[0] === '-') text += q.shift();
    while (q.length > 0) {
      const ch = q[0];
      if (/[0-9]/.test(ch)) text += q.shift();
      else if (allowDot && ch === '.' && !sawDot) {
        sawDot = true;
        text += q.shift();
      } else break;
    }
    const value = allowDot ? parseFloat(text) : parseInt(text, 10);
    return Number.isFinite(value) ? value : 0;
  }

  private callSerial(method: string, args: RuntimeValue[], formatArg: () => string): RuntimeValue {
    if (method === 'begin') return 0;
    if (method === 'print' || method === 'println') {
      const text = formatArg();
      this.serialBuffer += text;
      if (method === 'println') {
        this.onSerialLine(this.serialBuffer);
        this.serialBuffer = '';
      }
      return text.length;
    }
    if (method === 'available') {
      return this.serialInputQueue.length;
    }
    if (method === 'read') {
      const ch = this.serialInputQueue.shift();
      return ch !== undefined ? ch.charCodeAt(0) : -1;
    }
    if (method === 'readString') {
      const str = this.serialInputQueue.join('');
      this.serialInputQueue = [];
      return str;
    }
    if (method === 'readStringUntil') {
      const terminator = typeof args[0] === 'number' ? String.fromCharCode(args[0]) : String(args[0] ?? '\n');
      const idx = this.serialInputQueue.indexOf(terminator);
      const taken = idx >= 0 ? this.serialInputQueue.splice(0, idx + 1).slice(0, -1) : this.serialInputQueue.splice(0);
      return taken.join('');
    }
    if (method === 'peek') {
      const ch = this.serialInputQueue[0];
      return ch !== undefined ? ch.charCodeAt(0) : -1;
    }
    if (method === 'parseInt') return this.parseSerialNumber(false);
    if (method === 'parseFloat') return this.parseSerialNumber(true);
    if (method === 'write') {
      const text = typeof args[0] === 'number' ? String.fromCharCode(args[0] & 0xff) : String(args[0] ?? '');
      this.serialBuffer += text;
      return text.length;
    }
    return 0;
  }

  private callLcd(method: string, args: RuntimeValue[], formatArg: () => string): RuntimeValue {
    if (method === 'init' || method === 'begin' || method === 'backlight') {
      return 0;
    }
    if (method === 'clear') {
      this.hw.lcdLines = ['                ', '                '];
      this.hw.lcdCursor = { col: 0, row: 0 };
      return 0;
    }
    if (method === 'setCursor') {
      const col = Math.max(0, Math.min(15, Math.trunc(Number(args[0] ?? 0))));
      const row = Math.max(0, Math.min(1, Math.trunc(Number(args[1] ?? 0))));
      this.hw.lcdCursor = { col, row };
      return 0;
    }
    if (method === 'print') {
      const text = formatArg();
      const { col, row } = this.hw.lcdCursor;
      const chars = this.hw.lcdLines[row].padEnd(16, ' ').split('');
      for (let i = 0; i < text.length && col + i < 16; i++) {
        chars[col + i] = text[i];
      }
      this.hw.lcdLines[row] = chars.join('').slice(0, 16);
      this.hw.lcdCursor.col = Math.min(15, col + text.length);
      return text.length;
    }
    return 0;
  }

  private callServo(objName: string, method: string, args: RuntimeValue[]): RuntimeValue {
    if (method === 'attach') {
      const pin = Math.trunc(Number(args[0] ?? 9));
      this.hw.servoPins[objName] = pin;
      this.hw.pinModes[pin] = 'OUTPUT';
      return 0;
    }
    if (method === 'write') {
      const angle = Math.max(0, Math.min(180, Number(args[0] ?? 0)));
      const pin = this.hw.servoPins[objName] ?? 9;
      this.hw.pinModes[pin] = 'OUTPUT';
      this.hw.servoAngles[pin] = angle;
      this.hw.pinOutputs[pin] = angle / 180;
      return 0;
    }
    return 0;
  }

  private *callBuiltIn(name: string, args: RuntimeValue[]): Generator<YieldSignal, RuntimeValue | undefined, void> {
    switch (name) {
      case 'pinMode': {
        const pin = Math.trunc(Number(args[0] ?? 0));
        const modeNum = Math.trunc(Number(args[1] ?? 0));
        const mode: PinMode = modeNum === 1 ? 'OUTPUT' : modeNum === 2 ? 'INPUT_PULLUP' : 'INPUT';
        this.hw.pinModes[pin] = mode;
        if (mode === 'OUTPUT' && this.hw.pinOutputs[pin] === undefined) {
          this.hw.pinOutputs[pin] = 0;
        }
        return 0;
      }
      case 'digitalWrite': {
        const pin = Math.trunc(Number(args[0] ?? 0));
        const val = this.isTruthy(args[1]) ? 1 : 0;
        this.hw.pinOutputs[pin] = val;
        if (!this.hw.pinModes[pin]) this.hw.pinModes[pin] = 'OUTPUT';
        return 0;
      }
      case 'digitalRead': {
        const pin = Math.trunc(Number(args[0] ?? 0));
        if (this.hw.pinModes[pin] === 'OUTPUT') {
          return (this.hw.pinOutputs[pin] ?? 0) >= 0.5 ? 1 : 0;
        }
        const v = this.hw.pinInputVoltages[pin] ?? 0;
        return v >= this.spec.logicVoltage * 0.5 ? 1 : 0;
      }
      case 'analogWrite': {
        const pin = Math.trunc(Number(args[0] ?? 0));
        const raw = Math.max(0, Math.min(255, Number(args[1] ?? 0)));
        this.hw.pinModes[pin] = 'OUTPUT';
        this.hw.pinOutputs[pin] = raw / 255;
        return 0;
      }
      case 'analogRead': {
        const pin = Math.trunc(Number(args[0] ?? 0));
        const v = Math.max(0, Math.min(this.spec.logicVoltage, this.hw.pinInputVoltages[pin] ?? 0));
        return Math.round((v / this.spec.logicVoltage) * this.spec.adcMax);
      }
      case 'ledcSetup':
        return 0;
      case 'ledcAttachPin': {
        const pin = Math.trunc(Number(args[0] ?? 0));
        const channel = Math.trunc(Number(args[1] ?? 0));
        this.hw.ledcChannelToPin[channel] = pin;
        this.hw.pinModes[pin] = 'OUTPUT';
        return 0;
      }
      case 'ledcAttach': {
        const pin = Math.trunc(Number(args[0] ?? 0));
        this.hw.pinModes[pin] = 'OUTPUT';
        return 1;
      }
      case 'ledcWrite': {
        const chOrPin = Math.trunc(Number(args[0] ?? 0));
        const duty = Math.max(0, Math.min(255, Number(args[1] ?? 0)));
        const pin = this.hw.ledcChannelToPin[chOrPin] ?? chOrPin;
        this.hw.pinModes[pin] = 'OUTPUT';
        this.hw.pinOutputs[pin] = duty / 255;
        return 0;
      }
      case 'tone': {
        const pin = Math.trunc(Number(args[0] ?? 0));
        const freq = Math.max(31, Math.min(8000, Number(args[1] ?? 440)));
        this.hw.pinModes[pin] = 'OUTPUT';
        this.hw.pinOutputs[pin] = 1;
        this.hw.pinTones[pin] = freq;
        // tone(pin, freq, durationMs) stops by itself
        const durationMs = Number(args[2] ?? 0);
        if (durationMs > 0) this.toneEndMs.set(pin, this.currentTimeMs + durationMs);
        else this.toneEndMs.delete(pin);
        return 0;
      }
      case 'noTone': {
        const pin = Math.trunc(Number(args[0] ?? 0));
        this.hw.pinOutputs[pin] = 0;
        this.hw.pinTones[pin] = 0;
        this.toneEndMs.delete(pin);
        return 0;
      }
      case 'delay': {
        const ms = Math.max(0, Number(args[0] ?? 0));
        yield { type: 'delay', ms };
        return 0;
      }
      case 'delayMicroseconds': {
        const us = Math.max(0, Number(args[0] ?? 0));
        if (us >= 1000) yield { type: 'delay', ms: us / 1000 };
        return 0;
      }
      case 'millis':
        return Math.floor(this.currentTimeMs);
      case 'micros':
        return Math.floor(this.currentTimeMs * 1000);
      case 'map': {
        const x = Number(args[0] ?? 0);
        const inMin = Number(args[1] ?? 0);
        const inMax = Number(args[2] ?? 1);
        const outMin = Number(args[3] ?? 0);
        const outMax = Number(args[4] ?? 1);
        if (inMax === inMin) return outMin;
        return Math.trunc(((x - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin);
      }
      case 'constrain': {
        const x = Number(args[0] ?? 0);
        const lo = Number(args[1] ?? 0);
        const hi = Number(args[2] ?? 0);
        return Math.max(lo, Math.min(hi, x));
      }
      case 'min':
        return Math.min(Number(args[0] ?? 0), Number(args[1] ?? 0));
      case 'max':
        return Math.max(Number(args[0] ?? 0), Number(args[1] ?? 0));
      case 'abs':
        return Math.abs(Number(args[0] ?? 0));
      case 'sqrt':
        return Math.sqrt(Math.max(0, Number(args[0] ?? 0)));
      case 'pow':
        return Math.pow(Number(args[0] ?? 0), Number(args[1] ?? 0));
      case 'sin':
        return Math.sin(Number(args[0] ?? 0));
      case 'cos':
        return Math.cos(Number(args[0] ?? 0));
      case 'random': {
        if (args.length === 1) return Math.floor(Math.random() * Number(args[0]));
        const lo = Number(args[0] ?? 0);
        const hi = Number(args[1] ?? 1);
        return Math.floor(lo + Math.random() * (hi - lo));
      }
      case 'int':
      case 'long':
      case 'byte':
        return Math.trunc(Number(args[0] ?? 0));
      case 'float':
      case 'double':
        return Number(args[0] ?? 0);
      case 'bool':
        return this.isTruthy(args[0]);
      case 'String':
        return String(args[0] ?? '');
      default:
        return undefined;
    }
  }

  private isTruthy(val: RuntimeValue | undefined): boolean {
    if (val === undefined || val === false || val === 0 || val === '') return false;
    return true;
  }
}
