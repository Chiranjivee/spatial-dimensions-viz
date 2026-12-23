import type { SurfaceMesh } from './types';

/**
 * Everyday things as solid 4D objects.
 *
 * Each is a list of simple parts. Wherever the ordinary object is round, the
 * part is round through w too: a circle becomes a sphere, a ball a 4D ball. So
 * the slice at w = 0 is the familiar thing, and any other slice is what is left
 * of it when it is moved or turned through the fourth dimension.
 *
 * The same list drives the shader (`glsl`) and the CPU (`distance`), so each
 * part's formula appears twice below, once in each language. Keep them equal.
 */
type V4 = [number, number, number, number];
type V3 = [number, number, number];
type Kind = 'ball' | 'egg' | 'rod' | 'round' | 'can' | 'hoop' | 'icing' | 'lump';
type Paint = keyof typeof PAINT;

interface Part {
  kind: Kind;
  /** Centre, or one end of a rod. */
  a: V4;
  /** Sizes: see each formula. For a rod, its other end. */
  b: V4;
  /** An egg's long axis; a rod's two radii. */
  u?: V3;
  /** An egg's thin axis, then how much it is bent along its length. */
  n?: V4;
  /** carve removes the part; stain only colours what carving lays bare. */
  op?: 'add' | 'blend' | 'carve' | 'stain';
  /** How softly a part is blended in or carved out. */
  k?: number;
  /** An ordinary 3D part: it lies at one depth in w, with only just enough thickness to draw. */
  flat?: boolean;
  paint: Paint;
}

/** Plain colour for thumbnails, and the shader's version with its markings. */
const PAINT = {
  skin: { flat: '#c4161c', glsl: 'appleSkin(p)' },
  flesh: { flat: '#f6e7b4', glsl: 'mix(LIN(0.965, 0.906, 0.706), LIN(0.90, 0.84, 0.52), 0.5 * noise(p * 14.0))' },
  core: { flat: '#dccf86', glsl: 'LIN(0.863, 0.812, 0.525)' },
  seed: { flat: '#3b1d0e', glsl: 'LIN(0.231, 0.114, 0.055)' },
  stem: { flat: '#5d3b1e', glsl: 'mix(LIN(0.365, 0.231, 0.118), LIN(0.52, 0.42, 0.20), noise(p * 22.0))' },
  leaf: { flat: '#3f8f2b', glsl: 'mix(LIN(0.247, 0.561, 0.169), LIN(0.13, 0.40, 0.12), noise(p * vec4(9.0, 9.0, 26.0, 26.0)))' },
  dough: { flat: '#cf8a3a', glsl: 'dough(p)' },
  icing: { flat: '#f58ab4', glsl: 'sprinkles(p, LIN(0.961, 0.541, 0.706))' },
  glaze: { flat: '#1c63c7', glsl: 'LIN(0.11, 0.388, 0.78)' },
  china: { flat: '#f4f2ec', glsl: 'LIN(0.957, 0.949, 0.925)' },
  coffee: { flat: '#3a2012', glsl: 'mix(LIN(0.227, 0.125, 0.071), LIN(0.66, 0.43, 0.22), smoothstep(0.40, 0.50, length(p.xzw) + 0.05 * noise(p * 12.0)))' },
  rubber: { flat: '#ffc60a', glsl: 'LIN(1.0, 0.776, 0.039)' },
  beak: { flat: '#ff6a13', glsl: 'LIN(1.0, 0.416, 0.075)' },
  ink: { flat: '#141414', glsl: 'LIN(0.078, 0.078, 0.078)' },
  artery: { flat: '#d3202a', glsl: 'LIN(0.827, 0.125, 0.165)' },
  vein: { flat: '#2f5fd0', glsl: 'LIN(0.184, 0.373, 0.816)' },
  steel: { flat: '#b4bdc4', glsl: 'LIN(0.706, 0.741, 0.769)' },
  stone: { flat: '#ecd08a', glsl: 'mix(LIN(1.0, 0.93, 0.62), LIN(0.62, 0.40, 0.16), noise(p * 23.0) * 0.8)' },
  kidney: { flat: '#c2453c', glsl: 'LIN(0.78, 0.20, 0.18)' },
  pelvis: { flat: '#f2cd8c', glsl: 'LIN(0.96, 0.78, 0.46)' },
} as const;

// ─── Part formulas, twice ─────────────────────────────────────────────────

/** Half the thickness in w of parts marked flat. Real 3D things have none; these need some to be drawn. */
export const THIN = 0.05;
const THIN_GLSL = THIN.toFixed(3);

const PRIMITIVES_GLSL = /* glsl */ `
  #define LIN(r, g, b) pow(vec3(r, g, b), vec3(2.2))
  float ball(vec4 p, vec4 A, vec4 B, vec4 U, vec4 N) { return length(p - A) - B.x; }
  float egg(vec4 p, vec4 A, vec4 B, vec4 U, vec4 N) {
    vec4 d = p - A;
    vec4 q = vec4(dot(d.xyz, U.xyz), dot(d.xyz, N.xyz), dot(d.xyz, cross(N.xyz, U.xyz)), d.w);
    q.y += N.w * min(q.x * q.x, B.x * B.x);
    float k = length(q / B);
    float safe = 1.0 / (1.0 + abs(N.w) * B.x);   // bending stretches space by up to this much
    if (k < 1.0) return safe * (k - 1.0) * min(min(B.x, B.y), min(B.z, B.w));
    return safe * k * (k - 1.0) / length(q / (B * B));
  }
  float rod(vec4 p, vec4 A, vec4 B, vec4 U, vec4 N) {
    vec4 d = p - A, e = B - A;
    float h = clamp(dot(d, e) / dot(e, e), 0.0, 1.0);
    return length(d - e * h) - mix(U.x, U.y, h);
  }
  float round4(vec4 p, vec4 A, vec4 B, vec4 U, vec4 N) {
    vec4 d = p - A;
    d.y /= B.w;
    return 0.85 * (length(vec2(length(d.xzw) / (1.0 + B.z * d.y) - B.x, d.y)) - B.y);
  }
  float can(vec4 p, vec4 A, vec4 B, vec4 U, vec4 N) {
    vec4 d = p - A;
    vec2 q = vec2(length(d.xzw) - B.x, abs(d.y) - B.y) + B.z;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - B.z;
  }
  float hoop(vec4 p, vec4 A, vec4 B, vec4 U, vec4 N) {
    vec4 d = p - A;
    return length(vec2(length(d.xy) - B.x, length(d.zw))) - B.y;
  }
  float icing(vec4 p, vec4 A, vec4 B, vec4 U, vec4 N) {
    vec4 d = p - A;
    float coat = length(vec2(length(d.xzw) - B.x, d.y)) - B.y;
    float edge = B.z + B.w * dot(sin(d.xzw * 11.0), vec3(1.0)) - d.y;
    float h = max(0.05 - abs(coat - edge), 0.0) / 0.05;
    return 0.8 * (max(coat, edge) + h * h * 0.0125);
  }
  float lump(vec4 p, vec4 A, vec4 B, vec4 U, vec4 N) {
    vec4 d = p - A;
    vec3 a = sin(d.xyz * 31.0 + 1.0), b = sin(d.xyz * 57.0);
    return 0.6 * (length(d) - B.x * (0.86 + 0.13 * a.x * a.y * a.z + 0.05 * b.x * b.y * b.z));
  }
  /** Give a 3D shape its sliver of thickness in w. */
  float thin(float d, float w) {
    vec2 q = vec2(d, abs(w) - ${THIN_GLSL});
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0));
  }
`;

/** Math.hypot guards against overflow at several times the cost; nothing here comes near it. */
const len = (a: number, b: number, c = 0, d = 0) => Math.sqrt(a * a + b * b + c * c + d * d);
const FORMULA: Record<Kind, (p: V4, part: Required<Pick<Part, 'a' | 'b' | 'u' | 'n'>>) => number> = {
  ball: (p, { a, b }) => len(p[0] - a[0], p[1] - a[1], p[2] - a[2], p[3] - a[3]) - b[0],
  egg(p, { a, b, u, n }) {
    const [x, y, z, w] = [p[0] - a[0], p[1] - a[1], p[2] - a[2], p[3] - a[3]];
    const c = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const q0 = x * u[0] + y * u[1] + z * u[2];
    const q1 = x * n[0] + y * n[1] + z * n[2] + n[3] * Math.min(q0 * q0, b[0] * b[0]);
    const q2 = x * c[0] + y * c[1] + z * c[2];
    const k = len(q0 / b[0], q1 / b[1], q2 / b[2], w / b[3]);
    const safe = 1 / (1 + Math.abs(n[3]) * b[0]);
    if (k < 1) return safe * (k - 1) * Math.min(b[0], b[1], b[2], b[3]);
    return (safe * k * (k - 1)) / len(q0 / b[0] ** 2, q1 / b[1] ** 2, q2 / b[2] ** 2, w / b[3] ** 2);
  },
  rod(p, { a, b, u }) {
    let de = 0;
    let ee = 0;
    for (let i = 0; i < 4; i++) {
      de += (p[i] - a[i]) * (b[i] - a[i]);
      ee += (b[i] - a[i]) ** 2;
    }
    const h = Math.max(0, Math.min(1, de / ee));
    const r = [0, 1, 2, 3].map((i) => p[i] - a[i] - (b[i] - a[i]) * h);
    return len(r[0], r[1], r[2], r[3]) - (u[0] + (u[1] - u[0]) * h);
  },
  round(p, { a, b }) {
    const y = (p[1] - a[1]) / b[3];
    return 0.85 * (len(len(p[0] - a[0], p[2] - a[2], p[3] - a[3]) / (1 + b[2] * y) - b[0], y) - b[1]);
  },
  can(p, { a, b }) {
    const x = len(p[0] - a[0], p[2] - a[2], p[3] - a[3]) - b[0] + b[2];
    const y = Math.abs(p[1] - a[1]) - b[1] + b[2];
    return Math.min(Math.max(x, y), 0) + len(Math.max(x, 0), Math.max(y, 0)) - b[2];
  },
  hoop: (p, { a, b }) => len(len(p[0] - a[0], p[1] - a[1]) - b[0], p[2] - a[2], p[3] - a[3]) - b[1],
  icing(p, { a, b }) {
    const [x, y, z, w] = [p[0] - a[0], p[1] - a[1], p[2] - a[2], p[3] - a[3]];
    const coat = len(len(x, z, w) - b[0], y) - b[1];
    const edge = b[2] + b[3] * (Math.sin(x * 11) + Math.sin(z * 11) + Math.sin(w * 11)) - y;
    const h = Math.max(0.05 - Math.abs(coat - edge), 0) / 0.05;
    return 0.8 * (Math.max(coat, edge) + h * h * 0.0125);
  },
  lump(p, { a, b }) {
    const [x, y, z, w] = [p[0] - a[0], p[1] - a[1], p[2] - a[2], p[3] - a[3]];
    const big = Math.sin(x * 31 + 1) * Math.sin(y * 31 + 1) * Math.sin(z * 31 + 1);
    const small = Math.sin(x * 57) * Math.sin(y * 57) * Math.sin(z * 57);
    return 0.6 * (len(x, y, z, w) - b[0] * (0.86 + 0.13 * big + 0.05 * small));
  },
};

const MARKINGS_GLSL = /* glsl */ `
  vec4 hash4(vec4 p) {
    vec4 q = vec4(dot(p, vec4(127.1, 311.7, 74.7, 183.3)), dot(p, vec4(269.5, 183.3, 246.1, 113.5)),
                  dot(p, vec4(113.5, 271.9, 124.6, 311.7)), dot(p, vec4(419.2, 371.9, 53.7, 97.1)));
    return fract(sin(q) * 43758.5453);
  }
  vec4 corner(int i) { return vec4(i & 1, (i >> 1) & 1, (i >> 2) & 1, (i >> 3) & 1); }
  float noise(vec4 p) {
    #ifdef GLASS
      return 0.5;               // fine markings only muddy see-through sheets, and cost a lot
    #endif
    vec4 c = floor(p), f = p - c;
    f = f * f * (3.0 - 2.0 * f);
    float s = 0.0;
    for (int i = 0; i < 16; i++) {
      vec4 o = corner(i), w = mix(1.0 - f, f, o);
      s += hash4(c + o).x * w.x * w.y * w.z * w.w;
    }
    return s;
  }
  vec3 appleSkin(vec4 p) {
    float r = length(p.xzw);
    vec4 along = vec4(p.xzw / max(r, 1e-3) * 11.0, p.y * 1.1);
    float streak = noise(along) * 0.6 + noise(along * 2.3) * 0.4;
    vec3 c = mix(LIN(0.62, 0.03, 0.07), LIN(0.86, 0.13, 0.11), streak);
    float blush = smoothstep(0.52, 0.8, noise(vec4(p.xzw * 1.3 + 4.0, 1.0)));
    c = mix(c, LIN(0.93, 0.56, 0.18), 0.55 * blush * (0.6 + 0.6 * streak));
    c = mix(c, LIN(0.72, 0.70, 0.22), smoothstep(0.44, 0.10, r + 0.14 * streak) * smoothstep(0.0, 0.3, abs(p.y)));
    float fleck = smoothstep(0.80, 0.86, noise(p * 26.0));
    return mix(c, LIN(0.95, 0.78, 0.55), 0.55 * fleck);
  }
  vec3 dough(vec4 p) {
    float bake = noise(p * 7.0) * 0.5 + noise(p * 19.0) * 0.5;
    vec3 c = mix(LIN(0.84, 0.58, 0.27), LIN(0.68, 0.40, 0.15), bake);
    return mix(LIN(0.96, 0.82, 0.55), c, smoothstep(0.02, 0.11, abs(p.y + 0.02 + 0.03 * bake)));
  }
  vec3 sprinkles(vec4 p, vec3 base) {
    vec4 g = p * 8.5 + vec4(0.0, 0.0, 0.0, 0.5), c = floor(g - 0.5);
    for (int i = 0; i < 16; i++) {
      vec4 id = c + corner(i), h = hash4(id);
      vec4 way = normalize(hash4(id + 17.0) - 0.5), q = g - id - 0.5 - (h - 0.5) * 0.6;
      if (length(q - way * clamp(dot(q, way), -0.38, 0.38)) < 0.21) {
        float k = fract(h.x * 7.0 + h.y) * 5.0;
        return k < 1.0 ? LIN(1.0, 0.98, 0.94) : k < 2.0 ? LIN(0.16, 0.55, 0.90) : k < 3.0 ? LIN(1.0, 0.80, 0.10)
             : k < 4.0 ? LIN(0.20, 0.70, 0.42) : LIN(0.88, 0.14, 0.16);
      }
    }
    return base;
  }
`;

// ─── The objects ──────────────────────────────────────────────────────────

const unit = (v: number[]) => v.map((x) => x / Math.hypot(...v));
/** An egg's two axes, made exactly perpendicular. `bend` curls its ends away from n. */
function axes(u: V3, n: V3, bend = 0): Pick<Part, 'u' | 'n'> {
  const a = unit(u);
  const d = n[0] * a[0] + n[1] * a[1] + n[2] * a[2];
  const b = unit(n.map((x, i) => x - d * a[i]));
  return { u: a as V3, n: [b[0], b[1], b[2], bend] };
}

function apple(bite: number): Part[] {
  const way = unit([0.72, 0.1, 0.68]);
  const far = 1.46 - 0.93 * bite;
  // A scoop with a round end, running out past the skin so that the bite is always open.
  const tooth = (y: number, side: number, r: number): Part => {
    const at = (s: number): V4 => [way[0] * s - way[2] * side, way[1] * s + y, way[2] * s + way[0] * side, 0];
    return { kind: 'rod', op: 'carve', paint: 'flesh', a: at(far), b: at(far + 1), u: [r, r * 1.5, 0] };
  };
  return [
    { kind: 'round', a: [0, 0, 0, 0], b: [0.34, 0.6, 0.16, 1.2], paint: 'skin' },
    tooth(0, 0, 0.4),
    tooth(0.24, 0.1, 0.27),
    tooth(-0.25, 0.06, 0.27),
    { kind: 'egg', a: [0, 0, 0, 0], b: [0.27, 0.2, 0.2, 0.2], ...axes([0, 1, 0], [1, 0, 0]), op: 'stain', paint: 'core' },
    // Five seeds where an ordinary apple has them, and one more each way along w.
    ...[0, 1, 2, 3, 4].map((i): Part => {
      const t = (2 * Math.PI * i) / 5 + 0.75;
      return { kind: 'egg', a: [0.12 * Math.cos(t), 0, 0.12 * Math.sin(t), 0], b: [0.085, 0.034, 0.045, 0.045], ...axes([0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]), op: 'stain', paint: 'seed' };
    }),
    ...[-0.12, 0.12].map((w): Part => ({ kind: 'egg', a: [0, 0, 0, w], b: [0.085, 0.04, 0.04, 0.04], ...axes([0, 1, 0], [1, 0, 0]), op: 'stain', paint: 'seed' })),
    { kind: 'rod', a: [0, 0.5, 0, 0], b: [0.03, 0.82, 0.01, 0], u: [0.028, 0.03, 0], paint: 'stem' },
    { kind: 'rod', a: [0.03, 0.82, 0.01, 0], b: [0.13, 1.02, 0.03, 0], u: [0.03, 0.044, 0], op: 'blend', k: 0.04, paint: 'stem' },
    { kind: 'egg', a: [-0.29, 0.95, 0.1, 0], b: [0.33, 0.026, 0.15, 0.15], ...axes([-0.92, 0.2, 0.3], [0.1, 0.9, 0.35], 0.7), paint: 'leaf' },
  ];
}

const doughnut = (): Part[] => [
  { kind: 'round', a: [0, 0, 0, 0], b: [0.62, 0.35, 0, 1], paint: 'dough' },
  { kind: 'icing', a: [0, 0, 0, 0], b: [0.62, 0.378, 0.06, 0.03], paint: 'icing' },
];

function mug(fill: number): Part[] {
  const [low, high] = [-0.56, -0.5 + 1.04 * fill];
  return [
    { kind: 'can', a: [0, 0, 0, 0], b: [0.6, 0.66, 0.05, 0], paint: 'glaze' },
    { kind: 'hoop', a: [0.62, 0.02, 0, 0], b: [0.32, 0.078, 0, 0], op: 'blend', k: 0.08, paint: 'glaze' },
    { kind: 'can', a: [0, 0.2, 0, 0], b: [0.525, 0.76, 0.04, 0], op: 'carve', paint: 'china' },
    { kind: 'can', a: [0, (low + high) / 2, 0, 0], b: [0.53, (high - low) / 2, 0.01, 0], paint: 'coffee' },
  ];
}

function duck(): Part[] {
  const both = (f: (side: 1 | -1) => Part) => [f(1), f(-1)];
  return [
    { kind: 'egg', a: [-0.08, -0.32, 0, 0], b: [0.72, 0.42, 0.5, 0.5], ...axes([1, 0, 0], [0, 1, 0]), paint: 'rubber' },
    { kind: 'egg', a: [-0.68, -0.04, 0, 0], b: [0.3, 0.13, 0.2, 0.2], ...axes([-0.75, 0.66, 0], [0.66, 0.75, 0]), op: 'blend', k: 0.24, paint: 'rubber' },
    { kind: 'ball', a: [0.34, 0.36, 0, 0], b: [0.37, 0, 0, 0], op: 'blend', k: 0.16, paint: 'rubber' },
    ...both((s): Part => ({ kind: 'egg', a: [-0.16, -0.24, 0.44 * s, 0], b: [0.36, 0.1, 0.2, 0.16], ...axes([0.97, -0.22, 0], [0, 0.1, s]), op: 'blend', k: 0.05, paint: 'rubber' })),
    { kind: 'egg', a: [0.74, 0.3, 0, 0], b: [0.19, 0.055, 0.17, 0.17], ...axes([1, 0.12, 0], [0, 1, 0], -0.8), paint: 'beak' },
    { kind: 'egg', a: [0.71, 0.24, 0, 0], b: [0.14, 0.045, 0.13, 0.13], ...axes([1, -0.15, 0], [0, 1, 0]), paint: 'beak' },
    ...both((s): Part => ({ kind: 'ball', a: [0.6, 0.48, 0.21 * s, 0], b: [0.058, 0, 0, 0], paint: 'ink' })),
  ];
}

// ─── Turning a list of parts into something to draw ───────────────────────

const NAME: Record<Kind, string> = { ball: 'ball', egg: 'egg', rod: 'rod', round: 'round4', can: 'can', hoop: 'hoop', icing: 'icing', lump: 'lump' };

/** GLSL that works out d, the distance to a list of parts whose numbers start at `first` in uS. */
function walk(parts: Part[], first: number, colour: boolean): string {
  const at = (i: number) => {
    const u = [0, 1, 2, 3].map((k) => `uS[${(first + i) * 4 + k}]`);
    const f = NAME[parts[i].kind];
    return parts[i].flat ? `thin(${f}(vec4(p.xyz, ${u[0]}.w), ${u.join()}), p.w - ${u[0]}.w)` : `${f}(p, ${u.join()})`;
  };
  return parts
    .map((q, i) => {
      const mark = colour ? ` id = ${i};` : '';
      if (i === 0) return `d = ${at(0)};`;
      if (q.op === 'stain') return colour ? `if (bare && ${at(i)} < 0.0) id = ${i};` : '';
      const k = q.k?.toFixed(4);
      const melt = k && `h = max(${k} - abs(d - e), 0.0) / ${k};`;
      const round = k && `h * h * ${(q.k! / 4).toFixed(5)}`;
      if (q.op === 'carve') return `e = -${at(i)}; ${colour ? `if (e > d) {${mark} bare = true; } ` : ''}${melt ?? ''} d = max(d, e)${round ? ` + ${round}` : ''};`;
      return `e = ${at(i)}; ${colour ? `if (e < d) {${mark} bare = false; } ` : ''}${melt ?? ''} d = min(d, e)${round ? ` - ${round}` : ''};`;
    })
    .filter(Boolean)
    .join('\n      ');
}

function glslFor(parts: Part[], films: Part[][]): string {
  const paints = parts.map((q, i) => `if (id == ${i}) return ${PAINT[q.paint].glsl};`).join('\n      ');
  let first = parts.length;
  const sheets = films.map((film, i) => {
    const code = `${walk(film, first, false)}\n      f[${i}] = d;`;
    first += film.length;
    return code;
  });
  return /* glsl */ `
    uniform vec4 uS[${first * 4}];
    ${PRIMITIVES_GLSL}
    ${MARKINGS_GLSL}
    float de(vec4 p, out float trap) {
      float d, e, h;
      trap = 0.0;
      ${walk(parts, 0, false)}
      return d;
    }
    vec3 skin(vec4 p) {
      float d, e, h;
      int id = 0;
      bool bare = false;
      ${walk(parts, 0, true)}
      ${paints}
      return vec3(0.5);
    }${
      films.length
        ? /* glsl */ `
    #define FILMS ${films.length}
    void films(vec4 p, out float f[FILMS]) {
      float d, e, h;
      ${sheets.join('\n      ')}
    }
    vec3 filmColour(int i) {
      ${films.map((film, i) => `if (i == ${i}) return ${PAINT[film[0].paint].glsl};`).join('\n      ')}
      return vec3(0.5);
    }`
        : ''
    }`;
}

type Ready = Part & { u: V3; n: V4; ball: number };
/** Fill in what a part leaves out. `ball` is the radius round an egg that holds all of it, or 0 to always work it out. */
function ready(p: Part): Ready {
  const n = p.n ?? [0, 0, 0, 0];
  const ball = p.kind === 'egg' ? Math.max(...p.b) + Math.abs(n[3]) * p.b[0] ** 2 + THIN : 0;
  return { ...p, u: p.u ?? [0, 0, 0], n, ball };
}
function toPart(p: V4, q: Ready): number {
  if (!q.flat) return FORMULA[q.kind](p, q);
  const d = FORMULA[q.kind]([p[0], p[1], p[2], q.a[3]], q);
  const e = Math.abs(p[3] - q.a[3]) - THIN;
  return Math.min(Math.max(d, e), 0) + len(Math.max(d, 0), Math.max(e, 0));
}
function toAll(p: V4, parts: Ready[]): number {
  let d = Infinity;
  for (const q of parts) {
    if (q.op === 'stain') continue;
    if (q.ball > 0) {
      // Skip a part whose whole ball lies beyond what is already nearest.
      const away = len(p[0] - q.a[0], p[1] - q.a[1], p[2] - q.a[2], p[3] - q.a[3]) - q.ball;
      if (away > d + (q.k ?? 0)) continue;
    }
    const e = toPart(p, q);
    const k = q.k ?? 0;
    if (q.op === 'carve') {
      const h = k && d < Infinity ? Math.max(k - Math.abs(d + e), 0) / k : 0;
      d = Math.max(d, -e) + (h * h * k) / 4;
    } else {
      const h = k && d < Infinity ? Math.max(k - Math.abs(d - e), 0) / k : 0;
      d = Math.min(d, e) - (h * h * k) / 4;
    }
  }
  return d;
}

/** One sheet of a projection: the slice of something at a single depth in w. */
interface Sheet {
  points: Float32Array;
  index: Uint32Array;
  tangentU: Float32Array;
  tangentV: Float32Array;
  w: number;
  /** Which see-through film it belongs to, or −1 for the solid parts. */
  film: number;
  /** Meshed round the origin, and carried to its place by the object's `shift`. */
  moves?: boolean;
}

/** Mesh f inside a cube round the origin, with directions along the surface for lighting. */
function sheet(f: (x: number, y: number, z: number) => number, w: number, film: number, size: number, n: number): Sheet {
  const { points, index } = surfaceNet(f, size, n);
  const tangentU = new Float32Array(points.length);
  const tangentV = new Float32Array(points.length);
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = [points[i], points[i + 1], points[i + 2]];
    // Four samples at the corners of a tetrahedron give the direction outwards.
    const h = 0.004;
    const [a, b, c, d] = [f(x + h, y - h, z - h), f(x - h, y - h, z + h), f(x - h, y + h, z - h), f(x + h, y + h, z + h)];
    const g = unit([a - b - c + d, c + d - a - b, b + d - a - c]);
    // Any two directions across the normal will do for lighting.
    const s = Math.abs(g[1]) < 0.9 ? unit([g[2], 0, -g[0]]) : unit([0, -g[2], g[1]]);
    tangentU.set(s, i);
    tangentV.set([g[1] * s[2] - g[2] * s[1], g[2] * s[0] - g[0] * s[2], g[0] * s[1] - g[1] * s[0]], i);
  }
  return { points, index, tangentU, tangentV, w, film };
}

function joinSheets(sheets: Sheet[], scale: number): SurfaceMesh {
  const total = sheets.reduce((s, { points }) => s + points.length / 3, 0);
  const mesh: Required<SurfaceMesh> = {
    position: new Float32Array(total * 4),
    tangentU: new Float32Array(total * 4),
    tangentV: new Float32Array(total * 4),
    tint: new Float32Array(total * 3),
    index: new Uint32Array(sheets.reduce((s, { index }) => s + index.length, 0)),
    sheets: [],
  };
  let at = 0;
  let k = 0;
  for (const s of sheets) {
    mesh.sheets.push({ start: k, count: s.index.length, w: s.w * scale, firstVertex: at, vertices: s.points.length / 3, moves: !!s.moves });
    for (const i of s.index) mesh.index[k++] = i + at;
    for (let i = 0; i < s.points.length; i += 3, at++) {
      for (let c = 0; c < 3; c++) {
        mesh.position[at * 4 + c] = s.points[i + c] * scale;
        mesh.tangentU[at * 4 + c] = s.tangentU[i + c];
        mesh.tangentV[at * 4 + c] = s.tangentV[i + c];
      }
      mesh.position[at * 4 + 3] = s.w * scale;
      mesh.tint[at * 3] = s.film < 0 ? 1 : 0;
      mesh.tint[at * 3 + 1] = Math.max(0, s.film);
      mesh.tint[at * 3 + 2] = 1;
    }
  }
  return mesh;
}

export class Everyday {
  readonly glsl: string;
  /** Four vec4 per part, matching uS in the shader: solid parts first, then each film. */
  readonly numbers: Float32Array;
  protected parts: Ready[];
  protected films: Ready[][];

  /**
   * `reach` is the radius of a ball that holds the object; `depth` how far it
   * extends along w. Films are see-through skins drawn round the solid parts.
   */
  constructor(parts: Part[], readonly reach: number, readonly depth: number, films: Part[][] = []) {
    this.parts = parts.map(ready);
    this.films = films.map((f) => f.map(ready));
    this.glsl = glslFor(parts, films);
    this.numbers = new Float32Array([this.parts, ...this.films].flat().flatMap((p) => [...p.a, ...p.b, ...p.u, 0, ...p.n]));
  }

  /** Where the one moving part is, for objects that have one. Everything else about them stays fixed. */
  readonly shift?: V4;

  get seeThrough() {
    return this.films.length > 0;
  }
  /** A lower bound on the distance to the solid parts: negative inside. */
  distance(p: V4): number {
    return toAll(p, this.parts);
  }
  toFilm(i: number, p: V4): number {
    return toAll(p, this.films[i]);
  }
  /** Every separate skin the object has, for export. */
  get skins(): ((p: V4) => number)[] {
    return [(p: V4) => this.distance(p), ...this.films.map((_, i) => (p: V4) => this.toFilm(i, p))];
  }
  filmColour = (i: number): string => PAINT[this.films[i][0].paint].flat;

  /** Plain colour of the part at a point on the surface, as a hex string. */
  colour(p: V4): string {
    let d = Infinity;
    let paint: Paint = this.parts[0].paint;
    let bare = false;
    for (const q of this.parts) {
      const e = toPart(p, q);
      if (q.op === 'stain') {
        if (bare && e < 0) paint = q.paint;
      } else if (q.op === 'carve') {
        if (-e > d) [d, paint, bare] = [-e, q.paint, true];
      } else if (e < d) [d, paint, bare] = [e, q.paint, false];
    }
    return PAINT[paint].flat;
  }

  /**
   * The object's skin as nested sheets, each its slice at one depth in w. A
   * projection shows them all at once, as a tesseract shows a cube in a cube.
   */
  shells(scale: number): SurfaceMesh {
    const depths = [-0.93, -0.72, -0.4, 0, 0.4, 0.72, 0.93].map((k) => k * this.depth);
    return joinSheets(depths.map((w) => sheet((x, y, z) => this.distance([x, y, z, w]), w, -1, this.reach * 1.02, w === 0 ? 96 : 52)), scale);
  }
}

/**
 * Mesh the zero level of a distance function in a cube of half-width `size`:
 * one corner in each grid cell the surface passes through, joined across every
 * grid edge it cuts. Blocks too far from the surface are skipped.
 */
export function surfaceNet(f: (x: number, y: number, z: number) => number, size: number, n: number): { points: Float32Array; index: Uint32Array } {
  const m = n + 1;
  const step = (2 * size) / n;
  const at = (i: number) => -size + i * step;
  const id = (i: number, j: number, k: number) => (i * m + j) * m + k;
  const v = new Float32Array(m * m * m);
  const B = 4;
  for (let a = 0; a < m; a += B)
    for (let b = 0; b < m; b += B)
      for (let c = 0; c < m; c += B) {
        const half = (B * step) / 2;
        const far = f(at(a) + half, at(b) + half, at(c) + half);
        const skip = Math.abs(far) > half * 2.4;
        for (let i = a; i < Math.min(a + B, m); i++)
          for (let j = b; j < Math.min(b + B, m); j++)
            for (let k = c; k < Math.min(c + B, m); k++) v[id(i, j, k)] = skip ? far : f(at(i), at(j), at(k));
      }

  const slot = new Int32Array(m * m * m).fill(-1);
  const points: number[] = [];
  const index: number[] = [];
  // Grid neighbours along each axis, and the 12 edges of a cell as pairs of corners.
  const next = [m * m, m, 1];
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => (c & 1 ? next[0] : 0) + (c & 2 ? next[1] : 0) + (c & 4 ? next[2] : 0));
  const cell = new Float32Array(8);
  const quad = (a: number, b: number, c: number, d: number, inside: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (inside) index.push(a, b, c, a, c, d);
    else index.push(a, c, b, a, d, c);
  };
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      for (let k = 0; k < n; k++) {
        const o = id(i, j, k);
        // Nearly every cell is wholly inside or outside; leave those at once.
        let mask = 0;
        for (let c = 0; c < 8; c++) if ((cell[c] = v[o + corners[c]]) < 0) mask |= 1 << c;
        if (mask === 0 || mask === 255) continue;
        let x = 0;
        let y = 0;
        let z = 0;
        let cuts = 0;
        for (let axis = 0; axis < 3; axis++) {
          const bit = 1 << axis;
          for (let c = 0; c < 8; c++) {
            if (c & bit || !((mask >> c) & 1) === !((mask >> (c | bit)) & 1)) continue;
            const t = cell[c] / (cell[c] - cell[c | bit]);
            x += axis === 0 ? t : c & 1;
            y += axis === 1 ? t : (c >> 1) & 1;
            z += axis === 2 ? t : (c >> 2) & 1;
            cuts++;
          }
        }
        slot[o] = points.length / 3;
        points.push(at(i + x / cuts), at(j + y / cuts), at(k + z / cuts));
        // Cells are visited in order, so the ones behind this grid corner already have their points.
        const inside = (mask & 1) === 1;
        const [di, dj, dk] = next;
        if (j && k && inside !== !!(mask & 2)) quad(slot[o - dj - dk], slot[o - dk], slot[o], slot[o - dj], inside);
        if (i && k && inside !== !!(mask & 4)) quad(slot[o - di - dk], slot[o - di], slot[o], slot[o - dk], inside);
        if (i && j && inside !== !!(mask & 16)) quad(slot[o - di - dj], slot[o - dj], slot[o], slot[o - di], inside);
      }
  return { points: new Float32Array(points), index: new Uint32Array(index) };
}

// ─── The kidney stone ─────────────────────────────────────────────────────

/**
 * A see-through kidney and the stone inside it, all ordinary 3D things lying in
 * our space at w = 0. Lift the stone along w and there is nothing left between
 * it and the dish outside.
 */
const flat = (p: Omit<Part, 'flat'>): Part => ({ ...p, flat: true });
const KIDNEY: Part[] = [
  { kind: 'egg' as const, a: [-0.02, 0.1, 0, 0] as V4, b: [0.66, 0.36, 0.29, 1] as V4, ...axes([0, 1, 0], [1, 0, 0], 0.42), paint: 'kidney' as const },
  { kind: 'ball' as const, op: 'carve' as const, k: 0.18, a: [-0.52, 0.06, 0, 0] as V4, b: [0.23, 0, 0, 0] as V4, paint: 'kidney' as const },
].map(flat);
const tubeTo = (a: V3, b: V3, r0: number, r1: number, paint: Paint, k = 0): Part =>
  flat({ kind: 'rod', a: [...a, 0], b: [...b, 0], u: [r0, r1, 0], paint, ...(k && { op: 'blend' as const, k }) });
/** The hollow that collects urine, and the ureter leading down from it. This is where stones sit. */
const PELVIS: Part[] = [
  flat({ kind: 'ball', a: [-0.08, 0.02, 0, 0], b: [0.18, 0, 0, 0], paint: 'pelvis' }),
  tubeTo([-0.08, 0.05, 0], [-0.04, 0.42, 0], 0.06, 0.085, 'pelvis', 0.08),
  tubeTo([-0.05, 0.03, 0], [0.16, 0.12, 0.02], 0.06, 0.08, 'pelvis', 0.08),
  tubeTo([-0.08, 0, 0], [-0.03, -0.28, 0], 0.06, 0.085, 'pelvis', 0.08),
  tubeTo([-0.12, 0, 0], [-0.46, -0.13, 0], 0.13, 0.045, 'pelvis', 0.1),
  tubeTo([-0.46, -0.13, 0], [-0.54, -0.48, 0], 0.045, 0.042, 'pelvis', 0.03),
  tubeTo([-0.54, -0.48, 0], [-0.48, -0.88, 0], 0.042, 0.042, 'pelvis', 0.03),
];
const DISH: V3 = [0.62, -0.57, 0.12];
const FIXED: Part[] = [
  flat({ kind: 'can', a: [...DISH, 0], b: [0.25, 0.07, 0.03, 0], paint: 'steel' }),
  flat({ kind: 'can', op: 'carve', a: [DISH[0], DISH[1] + 0.16, DISH[2], 0], b: [0.215, 0.2, 0.03, 0], paint: 'steel' }),
  tubeTo([-0.9, 0.14, -0.05], [-0.5, 0.13, -0.05], 0.036, 0.034, 'artery'),
  tubeTo([-0.5, 0.13, -0.05], [-0.25, 0.32, -0.09], 0.034, 0.02, 'artery', 0.02),
  tubeTo([-0.5, 0.13, -0.05], [-0.27, -0.2, -0.11], 0.034, 0.02, 'artery', 0.02),
  tubeTo([-0.9, 0.28, 0.05], [-0.5, 0.22, 0.06], 0.05, 0.046, 'vein'),
  tubeTo([-0.5, 0.22, 0.06], [-0.24, 0.42, 0.09], 0.046, 0.024, 'vein', 0.02),
];
const STONE = 0.1;
const INSIDE: V3 = [-0.08, 0.02, 0];
const REST: V3 = [DISH[0], DISH[1] - 0.04 + STONE * 0.98, DISH[2]];

/** Where the stone is in 3D when carried a fraction of the way out: over in an arc, down into the dish. */
export const stoneAt = (across: number): V3 =>
  [0, 1, 2].map((i) => INSIDE[i] + (REST[i] - INSIDE[i]) * across + (i === 1 ? 1.2 * across * (1 - across) : 0)) as V3;

/** Sheets that never change are meshed once. */
const kept = new Map<string, Sheet>();
const once = (id: string, make: () => Sheet) => kept.get(id) ?? kept.set(id, make()).get(id)!;

export class KidneyStone extends Everyday {
  override readonly shift: V4;
  constructor(readonly lift: number, readonly across: number) {
    const at: V4 = [...stoneAt(across), lift];
    super([...FIXED, flat({ kind: 'lump', a: at, b: [STONE, 0, 0, 0], paint: 'stone' })], 1.08, 0.8, [KIDNEY, PELVIS]);
    this.shift = at;
  }
  override shells(scale: number): SurfaceMesh {
    const still = this.parts.slice(0, -1);
    const stone = { ...this.parts[this.parts.length - 1], a: [0, 0, 0, 0] as V4 };
    return joinSheets(
      [
        once('kidney', () => sheet((a, b, c) => this.toFilm(0, [a, b, c, 0]), 0, 0, 0.9, 64)),
        once('pelvis', () => sheet((a, b, c) => this.toFilm(1, [a, b, c, 0]), 0, 1, 1.0, 100)),
        once('fixed', () => sheet((a, b, c) => toAll([a, b, c, 0], still), 0, -1, 1.12, 110)),
        once('stone', () => ({ ...sheet((a, b, c) => toPart([a, b, c, 0], stone), 0, -1, STONE * 1.3, 30), moves: true })),
      ],
      scale,
    );
  }

  /** Lifted this far, the stone and the walls no longer share any depth in w. */
  static readonly CLEAR = 2 * THIN;

  /** Could the stone really be here? In our space it fits only in the hollow, or outside the kidney. */
  static fits(lift: number, across: number): boolean {
    if (lift >= KidneyStone.CLEAR) return true;
    const gap = KidneyStone.gaps(across);
    const room = STONE * 0.95;
    return gap.pelvis < -room || (gap.kidney > room && gap.pelvis > room && gap.fixed > room);
  }
  /** Ordinary 3D distances from the stone's middle to each wall. Negative means inside it. */
  static gaps(across: number) {
    const p: V4 = [...stoneAt(across), 0];
    return { kidney: toAll(p, WALLS.kidney), pelvis: toAll(p, WALLS.pelvis), fixed: toAll(p, WALLS.fixed) };
  }

  /** Move the stone as asked, stopping at the first thing it would run into. */
  static move(from: { lift: number; across: number }, to: { lift: number; across: number }) {
    let last = from;
    const n = 200;
    for (let i = 1; i <= n; i++) {
      const next = { lift: from.lift + ((to.lift - from.lift) * i) / n, across: from.across + ((to.across - from.across) * i) / n };
      if (!KidneyStone.fits(next.lift, next.across)) return { ...last, blocked: true };
      last = next;
    }
    return { ...to, blocked: false };
  }
}
/** The walls as plain 3D shapes, without the sliver of thickness they are drawn with. */
const solid3 = (parts: Part[]) => parts.map((p) => ready({ ...p, flat: false }));
const WALLS = { kidney: solid3(KIDNEY), pelvis: solid3(PELVIS), fixed: solid3(FIXED) };

export const everyday = {
  apple: (bite: number) => new Everyday(apple(bite), 1.2, 0.95),
  doughnut: () => new Everyday(doughnut(), 1.01, 1),
  mug: (fill: number) => new Everyday(mug(fill), 1.03, 0.6),
  duck: () => new Everyday(duck(), 1.0, 0.5),
  kidney: (lift: number, across: number) => new KidneyStone(lift, across),
};
