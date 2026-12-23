/**
 * A small complex-number expression language for the "your own" shapes.
 * Compiles to closures; never evaluates text as JavaScript.
 *
 *   z^3 - 1/z        sin(z)*exp(-i*z)        cos(u)*(2 + cos(v))
 */
export type C = [number, number];
type Env = Record<string, C>;
type Node = (env: Env) => C;

const add = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]];
const sub = (a: C, b: C): C => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a: C, b: C): C => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const exp = (a: C): C => {
  const r = Math.exp(a[0]);
  return [r * Math.cos(a[1]), r * Math.sin(a[1])];
};
const log = (a: C): C => [Math.log(Math.hypot(a[0], a[1])), Math.atan2(a[1], a[0])];

export function pow(a: C, b: C): C {
  if (a[0] === 0 && a[1] === 0) return b[0] === 0 && b[1] === 0 ? [1, 0] : [0, 0];
  if (b[1] === 0 && Number.isInteger(b[0]) && Math.abs(b[0]) <= 24) {
    let out: C = [1, 0];
    for (let i = 0; i < Math.abs(b[0]); i++) out = mul(out, a);
    return b[0] < 0 ? div([1, 0], out) : out;
  }
  // Keep real powers of positive reals exactly real.
  if (a[1] === 0 && b[1] === 0 && a[0] > 0) return [Math.pow(a[0], b[0]), 0];
  return exp(mul(b, log(a)));
}

const sin = (a: C): C => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])];
const cos = (a: C): C => [Math.cos(a[0]) * Math.cosh(a[1]), -Math.sin(a[0]) * Math.sinh(a[1])];
const sinh = (a: C): C => [Math.sinh(a[0]) * Math.cos(a[1]), Math.cosh(a[0]) * Math.sin(a[1])];
const cosh = (a: C): C => [Math.cosh(a[0]) * Math.cos(a[1]), Math.sinh(a[0]) * Math.sin(a[1])];

const FUNCTIONS: Record<string, (a: C) => C> = {
  sin,
  cos,
  tan: (a) => div(sin(a), cos(a)),
  sinh,
  cosh,
  tanh: (a) => div(sinh(a), cosh(a)),
  exp,
  log,
  ln: log,
  sqrt: (a) => (a[1] === 0 && a[0] >= 0 ? [Math.sqrt(a[0]), 0] : pow(a, [0.5, 0])),
  abs: (a) => [Math.hypot(a[0], a[1]), 0],
  re: (a) => [a[0], 0],
  im: (a) => [a[1], 0],
  arg: (a) => [Math.atan2(a[1], a[0]), 0],
  conj: (a) => [a[0], -a[1]],
};
const CONSTANTS: Record<string, C> = {
  i: [0, 1],
  pi: [Math.PI, 0],
  tau: [2 * Math.PI, 0],
  e: [Math.E, 0],
  phi: [(1 + Math.sqrt(5)) / 2, 0],
};

export class ExpressionError extends Error {}

/** Compile an expression in the given variables. Throws ExpressionError with a readable reason. */
export function compile(source: string, variables: string[]): (env: Env) => C {
  const tokens = source.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-zA-Z]+|\S/g) ?? [];
  let at = 0;
  const peek = () => tokens[at];
  const eat = (t: string) => (tokens[at] === t ? (at++, true) : false);
  const need = (t: string) => {
    if (!eat(t)) throw new ExpressionError(peek() ? `Expected “${t}” before “${peek()}”` : `Missing “${t}” at the end`);
  };

  function sum(): Node {
    let left = product();
    for (;;) {
      const l = left;
      if (eat('+')) {
        const r = product();
        left = (e) => add(l(e), r(e));
      } else if (eat('-')) {
        const r = product();
        left = (e) => sub(l(e), r(e));
      } else return left;
    }
  }
  function product(): Node {
    let left = unary();
    for (;;) {
      const l = left;
      const t = peek();
      if (eat('*')) {
        const r = unary();
        left = (e) => mul(l(e), r(e));
      } else if (eat('/')) {
        const r = unary();
        left = (e) => div(l(e), r(e));
      } else if (t !== undefined && (t === '(' || /^[\w.]/.test(t))) {
        // Implied multiplication: 2z, 3(u+1)
        const r = power();
        left = (e) => mul(l(e), r(e));
      } else return left;
    }
  }
  function unary(): Node {
    if (eat('-')) {
      const r = unary();
      return (e) => sub([0, 0], r(e));
    }
    if (eat('+')) return unary();
    return power();
  }
  function power(): Node {
    const base = atom();
    if (!eat('^')) return base;
    const ex = unary();
    return (e) => pow(base(e), ex(e));
  }
  function atom(): Node {
    const t = peek();
    if (t === undefined) throw new ExpressionError('The formula ends too early');
    at++;
    if (t === '(') {
      const inner = sum();
      need(')');
      return inner;
    }
    if (/^[\d.]/.test(t)) {
      const c: C = [parseFloat(t), 0];
      return () => c;
    }
    if (variables.includes(t)) return (e) => e[t];
    if (t in FUNCTIONS) {
      need('(');
      const arg = sum();
      need(')');
      const f = FUNCTIONS[t];
      return (e) => f(arg(e));
    }
    if (t in CONSTANTS) {
      const c = CONSTANTS[t];
      return () => c;
    }
    if (/^[a-zA-Z]/.test(t)) {
      throw new ExpressionError(`“${t}” is not a known name. You can use ${variables.join(', ')}`);
    }
    throw new ExpressionError(`Did not expect “${t}” here`);
  }

  if (!tokens.length) throw new ExpressionError('Type a formula');
  const root = sum();
  if (at < tokens.length) throw new ExpressionError(`Did not expect “${peek()}” here`);
  return root;
}
