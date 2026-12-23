import { compile, pow, type C } from '../math/expr';
import type { Segments, SurfaceMesh } from './types';

type Point = [number, number, number, number];
type Patch = (u: number, v: number) => Point;

export interface PatchOptions {
  u: [number, number];
  v: [number, number];
  nu: number;
  nv: number;
  /** Draw a grid line every so many steps. 0 leaves that direction out. */
  gridU?: number;
  gridV?: number;
  /** Hue in turns. */
  hue?: (u: number, v: number, p: Point) => number;
  /** Negative where the surface should be cut away. */
  keep?: (p: Point) => number;
}

export interface Built {
  surface: SurfaceMesh;
  segments: Segments;
}

/** Sample one or more patches into a mesh plus grid lines, scaled to fit the unit ball. */
export function buildSurface(patches: { f: Patch; o: PatchOptions }[], fit: { centre: boolean } = { centre: true }): Built {
  const total = patches.reduce((s, { o }) => s + (o.nu + 1) * (o.nv + 1), 0);
  const position = new Float32Array(total * 4);
  const tangentU = new Float32Array(total * 4);
  const tangentV = new Float32Array(total * 4);
  const tint = new Float32Array(total * 3);
  const index: number[] = [];
  const lines: number[] = [];
  let at = 0;

  for (const { f, o } of patches) {
    const base = at;
    const du = (o.u[1] - o.u[0]) / o.nu;
    const dv = (o.v[1] - o.v[0]) / o.nv;
    const h = 1e-3;
    for (let i = 0; i <= o.nu; i++) {
      for (let j = 0; j <= o.nv; j++, at++) {
        const u = o.u[0] + du * i;
        const v = o.v[0] + dv * j;
        const p = f(u, v);
        const pu = f(u + h * du, v);
        const mu = f(u - h * du, v);
        const pv = f(u, v + h * dv);
        const mv = f(u, v - h * dv);
        let keep = o.keep ? o.keep(p) : 1;
        if (!p.every(Number.isFinite)) keep = -1e3;
        for (let k = 0; k < 4; k++) {
          position[at * 4 + k] = keep <= -1e3 ? 0 : p[k];
          tangentU[at * 4 + k] = pu[k] - mu[k];
          tangentV[at * 4 + k] = pv[k] - mv[k];
        }
        normalise(tangentU, at);
        normalise(tangentV, at);
        const hue = 2 * Math.PI * (o.hue ? o.hue(u, v, p) : 0);
        tint[at * 3] = Math.cos(hue) || 0;
        tint[at * 3 + 1] = Math.sin(hue) || 0;
        tint[at * 3 + 2] = Math.max(-1e3, Math.min(1e3, keep));
      }
    }
    const id = (i: number, j: number) => base + i * (o.nv + 1) + j;
    const k = (n: number) => tint[n * 3 + 2];
    for (let i = 0; i < o.nu; i++) {
      for (let j = 0; j < o.nv; j++) {
        const [a, b, c, d] = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
        if (k(a) <= -1e3 || k(b) <= -1e3 || k(c) <= -1e3 || k(d) <= -1e3) continue;
        if (Math.max(k(a), k(b), k(c), k(d)) < 0) continue;
        index.push(a, b, c, a, c, d);
      }
    }
    const line = (a: number, b: number) => {
      if (k(a) >= 0 && k(b) >= 0) lines.push(a, b);
    };
    if (o.gridU) for (let i = 0; i <= o.nu; i += o.gridU) for (let j = 0; j < o.nv; j++) line(id(i, j), id(i, j + 1));
    if (o.gridV) for (let j = 0; j <= o.nv; j += o.gridV) for (let i = 0; i < o.nu; i++) line(id(i, j), id(i + 1, j));
  }

  // Fit to the unit ball, looking only at the parts that will be drawn.
  const used = new Set(index);
  const mid = [0, 0, 0, 0];
  if (fit.centre && used.size) {
    const lo = [Infinity, Infinity, Infinity, Infinity];
    const hi = lo.map(() => -Infinity);
    for (const i of used) {
      if (tint[i * 3 + 2] < 0) continue;
      for (let c = 0; c < 4; c++) {
        lo[c] = Math.min(lo[c], position[i * 4 + c]);
        hi[c] = Math.max(hi[c], position[i * 4 + c]);
      }
    }
    for (let c = 0; c < 4; c++) mid[c] = (lo[c] + hi[c]) / 2;
  }
  let reach = 1e-9;
  for (const i of used) {
    if (tint[i * 3 + 2] < 0) continue;
    reach = Math.max(reach, Math.hypot(...mid.map((m, c) => position[i * 4 + c] - m)));
  }
  for (let i = 0; i < total; i++) for (let c = 0; c < 4; c++) position[i * 4 + c] = (position[i * 4 + c] - mid[c]) / reach;

  const ends = new Float32Array(lines.length * 4);
  const lineTint = new Float32Array(lines.length / 2);
  for (let s = 0; s < lines.length; s++) {
    ends.set(position.subarray(lines[s] * 4, lines[s] * 4 + 4), s * 4);
    if (s % 2 === 0) {
      const a = lines[s] * 3;
      lineTint[s / 2] = (Math.atan2(tint[a + 1], tint[a]) / (2 * Math.PI) + 1) % 1;
    }
  }
  return {
    surface: { position, tangentU, tangentV, tint, index: new Uint32Array(index) },
    segments: { ends, tint: lineTint },
  };
}

function normalise(a: Float32Array, i: number) {
  const n = Math.hypot(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]);
  for (let k = 0; k < 4; k++) a[i * 4 + k] = n > 1e-12 && Number.isFinite(n) ? a[i * 4 + k] / n : 0;
}

const TAU = 2 * Math.PI;
const { cos, sin, cosh, sinh, sqrt, PI } = Math;

export const cliffordTorus = () =>
  buildSurface(
    [
      {
        f: (u, v) => [cos(u) * Math.SQRT1_2, sin(u) * Math.SQRT1_2, cos(v) * Math.SQRT1_2, sin(v) * Math.SQRT1_2],
        o: { u: [0, TAU], v: [0, TAU], nu: 128, nv: 128, gridU: 8, gridV: 8, hue: (u) => u / TAU },
      },
    ],
    { centre: false },
  );

/** Lawson's minimal surfaces in the 3-sphere. (2, 1) is a Klein bottle; odd pairs are tori. */
export const lawson = (m: number, k: number) =>
  buildSurface(
    [
      {
        f: (u, v) => [cos(m * u) * cos(v), sin(m * u) * cos(v), cos(k * u) * sin(v), sin(k * u) * sin(v)],
        o: {
          u: [0, TAU],
          v: [0, PI],
          nu: Math.min(480, 120 * Math.max(m, k)),
          nv: 96,
          gridU: 12,
          gridV: 8,
          hue: (u) => u / TAU,
        },
      },
    ],
    { centre: false },
  );

/** The Klein bottle as it sits in 4D, where it never passes through itself. */
export const kleinBottle = () =>
  buildSurface([
    {
      f: (u, v) => [
        cos(u) * (1 + 0.5 * cos(v)),
        sin(u) * (1 + 0.5 * cos(v)),
        0.5 * sin(v) * cos(u / 2),
        0.5 * sin(v) * sin(u / 2),
      ],
      o: { u: [0, TAU], v: [0, TAU], nu: 160, nv: 96, gridU: 8, gridV: 8, hue: (_, v) => v / TAU },
    },
  ]);

/** The projective plane: a sphere with opposite points glued, via products of coordinates. */
export const projectivePlane = () =>
  buildSurface(
    [
      {
        f: (u, v) => {
          const x = sin(v) * cos(u);
          const y = sin(v) * sin(u);
          const z = cos(v);
          return [2 * x * y, 2 * x * z, 2 * y * z, x * x - y * y];
        },
        o: { u: [0, TAU], v: [0, PI / 2], nu: 160, nv: 80, gridU: 8, gridV: 8, hue: (u) => u / TAU },
      },
    ],
    { centre: false },
  );

/** z₁ⁿ + z₂ⁿ = 1 in two complex dimensions (Hanson's patches). For n = 5, a slice of the Calabi–Yau quintic. */
export function calabiYau(n: number) {
  const patches: { f: Patch; o: PatchOptions }[] = [];
  const cells = n > 6 ? 14 : 18;
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      const ra: C = [cos((TAU * a) / n), sin((TAU * a) / n)];
      const rb: C = [cos((TAU * b) / n), sin((TAU * b) / n)];
      patches.push({
        f: (x, y) => {
          const p = pow([cosh(x) * cos(y), sinh(x) * sin(y)], [2 / n, 0]);
          const q = pow([cosh(x) * sin(y), -sinh(x) * cos(y)], [2 / n, 0]);
          return [
            ra[0] * p[0] - ra[1] * p[1],
            rb[0] * q[0] - rb[1] * q[1],
            ra[0] * p[1] + ra[1] * p[0],
            rb[0] * q[1] + rb[1] * q[0],
          ];
        },
        o: {
          u: [-1, 1],
          v: [0, PI / 2],
          nu: cells,
          nv: cells,
          gridU: cells / 2,
          gridV: cells / 2,
          hue: () => ((a + b * 2) % n) / n,
        },
      });
    }
  }
  return buildSurface(patches, { centre: false });
}

/** Tube round a closed space curve, handed back as a point in 3D plus the tube angle. */
function tube(curve: (t: number) => number[], radius: number) {
  const d = (t: number, h = 1e-3) => {
    const a = curve(t + h);
    const b = curve(t - h);
    return a.map((x, i) => (x - b[i]) / (2 * h));
  };
  const unit = (a: number[]) => {
    const n = Math.hypot(...a) || 1;
    return a.map((x) => x / n);
  };
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return (t: number, s: number) => {
    const p = curve(t);
    const T = unit(d(t));
    const a = d(t + 1e-2);
    const b = d(t - 1e-2);
    const B = unit(cross(T, a.map((x, i) => x - b[i])));
    const N = cross(B, T);
    return p.map((x, i) => x + radius * (cos(s) * N[i] + sin(s) * B[i]));
  };
}

const trefoilCurve = (t: number) => [sin(t) + 2 * sin(2 * t), cos(t) - 2 * cos(2 * t), -sin(3 * t)];

/** An ordinary 3D trefoil lying in w = 0. It has a handedness, so a turn through 4D visibly mirrors it. */
export function trefoil() {
  const f = tube(trefoilCurve, 0.55);
  return buildSurface([
    {
      f: (u, v) => [...(f(u, v) as [number, number, number]), 0],
      o: { u: [0, TAU], v: [0, TAU], nu: 240, nv: 32, gridU: 8, hue: (u) => u / TAU },
    },
  ]);
}

/** A right-handed conch in w = 0. */
export const seashell = () =>
  buildSurface([
    {
      f: (u, v) => {
        const s = Math.exp(0.155 * (u - 6.5 * PI));
        const r = 1 + 0.045 * cos(18 * u);
        return [s * (1.1 + r * cos(v)) * cos(u), s * (1.1 + r * cos(v)) * sin(u), s * (1.15 * r * sin(v) - 3.1), 0];
      },
      o: { u: [0, 6.5 * PI], v: [0, TAU], nu: 640, nv: 48, gridU: 0, gridV: 8, hue: (u) => 0.62 + u / 60 },
    },
  ]);

/** A trefoil lifted off a plane and spun round it through 4D: a torus that is itself knotted. */
export function spunTrefoil() {
  const f = tube(trefoilCurve, 0);
  return buildSurface([
    {
      f: (u, v) => {
        const [x, y, z] = f(u, 0);
        const r = y + 4.4;
        return [x, z * 1.4, r * cos(v), r * sin(v)];
      },
      o: { u: [0, TAU], v: [0, TAU], nu: 192, nv: 96, gridU: 6, gridV: 8, hue: (u) => u / TAU },
    },
  ]);
}

/** Every branch of w = z^(p/q) at once. */
export function rootSurface(p: number, q: number) {
  return buildSurface(
    [
      {
        f: (r, t) => {
          const zr = r ** q;
          const wr = r ** p;
          return [zr * cos(q * t), zr * sin(q * t), wr * cos(p * t), wr * sin(p * t)];
        },
        o: { u: [0, 1], v: [0, TAU], nu: 40, nv: 72 * Math.max(p, q), gridU: 5, gridV: 9, hue: (_, t) => (p * t) / TAU },
      },
    ],
    { centre: false },
  );
}

/** Graph of a complex function: (Re z, Im z, Re f, Im f). Colour is the angle of f. */
export function complexGraph(source: string, radius: number, height: number) {
  const f = compile(source, ['z']);
  return buildSurface(
    [
      {
        f: (r, t) => {
          const z: C = [r * cos(t), r * sin(t)];
          const [a, b] = f({ z });
          return [z[0], z[1], a, b];
        },
        o: {
          u: [radius * 1e-3, radius],
          v: [0, TAU],
          nu: 120,
          nv: 240,
          gridU: 10,
          gridV: 10,
          hue: (_u, _v, p) => Math.atan2(p[3], p[2]) / TAU,
          keep: (p) => height - Math.hypot(p[2], p[3]),
        },
      },
    ],
    { centre: true },
  );
}

/** Any surface x, y, z, w of u and v, each running from 0 to 2π. */
export function parametric(x: string, y: string, z: string, w: string, spanU: number, spanV: number) {
  const fs = [x, y, z, w].map((s) => compile(s, ['u', 'v']));
  return buildSurface([
    {
      f: (u, v) => fs.map((f) => f({ u: [u, 0], v: [v, 0] })[0]) as Point,
      o: { u: [0, spanU * PI], v: [0, spanV * PI], nu: 160, nv: 160, gridU: 8, gridV: 8, hue: (u) => u / (spanU * PI) },
    },
  ]);
}

/** Great circles of the 3-sphere, one for each point of an ordinary sphere. No two meet; every two are linked. */
export function hopf(rings: number, perRing: number): Segments {
  const steps = 72;
  const ends: number[] = [];
  const tint: number[] = [];
  for (let r = 0; r < rings; r++) {
    const th = (PI * (r + 0.5)) / rings;
    for (let j = 0; j < perRing; j++) {
      const ph = (TAU * j) / perRing;
      const at = (s: number) => [
        cos(th / 2) * cos(s + ph),
        cos(th / 2) * sin(s + ph),
        sin(th / 2) * cos(s),
        sin(th / 2) * sin(s),
      ];
      for (let s = 0; s < steps; s++) {
        ends.push(...at((TAU * s) / steps), ...at((TAU * (s + 1)) / steps));
        tint.push((j / perRing + r * 0.08) % 1);
      }
    }
  }
  return { ends: new Float32Array(ends), tint: new Float32Array(tint) };
}

/** A closed curve winding p times one way and q times the other round the Clifford torus. */
export function torusKnots(p: number, q: number, strands: number): Segments {
  const steps = 160 * Math.max(p, q);
  const ends: number[] = [];
  const tint: number[] = [];
  const h = Math.SQRT1_2;
  for (let k = 0; k < strands; k++) {
    const o = (TAU * k) / (strands * p);
    const at = (t: number) => [h * cos(p * t), h * sin(p * t), h * cos(q * t + o * p), h * sin(q * t + o * p)];
    for (let s = 0; s < steps; s++) {
      ends.push(...at((TAU * s) / steps), ...at((TAU * (s + 1)) / steps));
      tint.push((k / strands + s / steps / strands) % 1);
    }
  }
  return { ends: new Float32Array(ends), tint: new Float32Array(tint) };
}

type Flow = (s: number[]) => number[];
export const FLOWS: Record<string, { label: string; start: number[]; dt: number; skip: number; f: Flow; stretch: number[] }> = {
  rossler: {
    label: 'Hyperchaotic Rössler',
    start: [-10, -6, 0, 10],
    dt: 0.02,
    skip: 2000,
    f: ([x, y, z, w]) => [-y - z, x + 0.25 * y + w, 3 + x * z, -0.5 * z + 0.05 * w],
    stretch: [1, 1, 0.45, 1.6],
  },
  lorenz: {
    label: 'Hyperchaotic Lorenz',
    start: [1, 1, 1, 0],
    dt: 0.0045,
    skip: 2000,
    f: ([x, y, z, w]) => [10 * (y - x) + w, 28 * x - y - x * z, x * y - (8 / 3) * z, -y * z - w],
    stretch: [1, 1, 1, 0.16],
  },
};

/** Follow a 4D differential equation (fourth-order Runge–Kutta) and scale the path to the unit ball. */
export function flow(id: string, length: number): Segments {
  const { start, dt, skip, f, stretch } = FLOWS[id] ?? FLOWS.rossler;
  let s = [...start];
  const along = (a: number[], b: number[], h: number) => a.map((x, i) => x + b[i] * h);
  const pts: number[][] = [];
  for (let i = 0; i < skip + length; i++) {
    const a = f(s);
    const b = f(along(s, a, dt / 2));
    const c = f(along(s, b, dt / 2));
    const d = f(along(s, c, dt));
    s = s.map((x, k) => x + (dt / 6) * (a[k] + 2 * b[k] + 2 * c[k] + d[k]));
    if (i >= skip) pts.push(s.map((x, k) => x * stretch[k]));
  }
  const mid = [0, 1, 2, 3].map((k) => pts.reduce((t, p) => t + p[k], 0) / pts.length);
  // Fit most of the path rather than its rare long excursions.
  const radii = pts.map((p) => sqrt(p.reduce((t, x, k) => t + (x - mid[k]) ** 2, 0))).sort((a, b) => a - b);
  const reach = radii[Math.floor(radii.length * 0.97)];
  const ends = new Float32Array((pts.length - 1) * 8);
  const tint = new Float32Array(pts.length - 1);
  for (let i = 0; i + 1 < pts.length; i++) {
    for (let k = 0; k < 4; k++) {
      ends[i * 8 + k] = (pts[i][k] - mid[k]) / reach;
      ends[i * 8 + 4 + k] = (pts[i + 1][k] - mid[k]) / reach;
    }
    tint[i] = (0.999 * i) / pts.length;
  }
  return { ends, tint };
}
