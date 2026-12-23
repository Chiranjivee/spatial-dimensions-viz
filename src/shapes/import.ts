import type { Segments, SurfaceMesh } from './types';

/** How a flat 3D model is carried into the fourth dimension. */
export type Lift = 'flat' | 'prism' | 'cone';

interface Model {
  verts: number[][]; // 3 or 4 numbers each
  faces: number[][];
}

/** Reads Wavefront OBJ, and OFF / 4OFF files. */
export function parseModel(text: string): Model {
  const trimmed = text.replace(/#.*$/gm, '').trim();
  const head = /^(4?)(?:ST|C|N)*OFF\b/i.exec(trimmed);
  if (head) {
    const t = trimmed.slice(head[0].length).trim().split(/\s+/).map(Number);
    const size = head[1] ? 4 : 3;
    const [nv, nf] = t;
    let at = 3;
    const verts = Array.from({ length: nv }, () => t.slice(at, (at += size)));
    const faces = Array.from({ length: nf }, () => {
      const n = t[at++];
      return t.slice(at, (at += n));
    });
    return check({ verts, faces });
  }
  const verts: number[][] = [];
  const faces: number[][] = [];
  for (const line of trimmed.split(/\r?\n/)) {
    const [kind, ...rest] = line.trim().split(/\s+/);
    if (kind === 'v') verts.push(rest.slice(0, 3).map(Number));
    if (kind === 'f') {
      faces.push(
        rest.map((r) => {
          const i = parseInt(r, 10);
          return i < 0 ? verts.length + i : i - 1;
        }),
      );
    }
  }
  return check({ verts, faces });
}

function check(m: Model): Model {
  if (!m.verts.length || !m.faces.length) throw new Error('No faces found. Use an OBJ or OFF file with a mesh in it');
  if (m.verts.length > 200000) throw new Error('That model is too large. Keep it under 200,000 corners');
  if (m.verts.some((v) => v.some((x) => !Number.isFinite(x)))) throw new Error('Some corner positions in that file are not numbers');
  if (m.faces.some((f) => f.some((i) => !(i >= 0 && i < m.verts.length)))) throw new Error('A face refers to a corner that is not in the file');
  return m;
}

/** A demo model for when nothing has been loaded: a chunky letter R, which has a handedness. */
export function letterR(): Model {
  const outline = [
    [-0.62, -1], [-0.22, -1], [-0.22, -0.28], [0.02, -0.28], [0.36, -1], [0.8, -1], [0.4, -0.2],
    [0.62, -0.02], [0.72, 0.32], [0.64, 0.68], [0.38, 0.92], [0, 1], [-0.62, 1],
  ];
  const hole = [[-0.22, 0.06], [0.06, 0.06], [0.26, 0.14], [0.33, 0.34], [0.26, 0.55], [0.06, 0.64], [-0.22, 0.64]];
  const n = outline.length;
  const h = hole.length;
  const verts = [-0.24, 0.24].flatMap((z) => [...outline, ...hole].map(([x, y]) => [x, y, z]));
  // Strips between the outline and the hole, worked out by hand for this letter.
  const front = [
    [0, 1, 2, n], [0, n, n + h - 1, 12], [12, n + h - 1, n + h - 2, 11], [11, n + h - 2, n + h - 3, 10], [10, n + h - 3, 9],
    [9, n + h - 3, n + 3, 8], [8, n + 3, n + 2, 7], [7, n + 2, 6], [6, n + 2, n + 1, 3], [3, n + 1, n, 2], [3, 4, 5, 6],
  ];
  const layer = n + h;
  const faces = [...front.map((f) => [...f].reverse()), ...front.map((f) => f.map((i) => i + layer))];
  for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, ((i + 1) % n) + layer, i + layer]);
  for (let i = 0; i < h; i++) faces.push([n + ((i + 1) % h), n + i, n + i + layer, n + ((i + 1) % h) + layer]);
  return { verts, faces };
}

/** Put a model into 4D: as it is, swept along w, or drawn to a point along w. */
export function lift(model: Model, how: Lift, height: number): { surface: SurfaceMesh; segments: Segments; faces: number } {
  const lo = [0, 1, 2, 3].map((k) => model.verts.reduce((m, v) => Math.min(m, v[k] ?? 0), Infinity));
  const hi = [0, 1, 2, 3].map((k) => model.verts.reduce((m, v) => Math.max(m, v[k] ?? 0), -Infinity));
  const mid = lo.map((l, k) => (l + hi[k]) / 2);
  const reach = model.verts.reduce((m, v) => Math.max(m, Math.hypot(...mid.map((c, k) => (v[k] ?? 0) - c))), 1e-9);
  const flat = model.verts.map((v) => mid.map((c, k) => ((v[k] ?? 0) - c) / reach));

  let verts = flat;
  const quads: number[][] = [];
  const n = flat.length;
  const edges = featureEdges(model);
  const lines: [number, number][] = [...edges.sharp];
  if (how === 'prism') {
    verts = [...flat.map((v) => [v[0], v[1], v[2], -height / 2]), ...flat.map((v) => [v[0], v[1], v[2], height / 2])];
    for (const f of model.faces) quads.push(f, f.map((i) => i + n));
    for (const [a, b] of edges.sharp) quads.push([a, b, b + n, a + n]), lines.push([a + n, b + n]);
    for (const i of edges.corners) lines.push([i, i + n]);
  } else if (how === 'cone') {
    verts = [...flat.map((v) => [v[0], v[1], v[2], -height / 2]), [0, 0, 0, height / 2]];
    quads.push(...model.faces);
    for (const [a, b] of edges.sharp) quads.push([a, b, n]);
    for (const i of edges.corners) lines.push([i, n]);
  } else quads.push(...model.faces);
  const far = verts.reduce((m, v) => Math.max(m, Math.hypot(...v)), 1);
  verts = verts.map((v) => v.map((x) => x / far));

  const position: number[] = [];
  const tangentU: number[] = [];
  const tangentV: number[] = [];
  const tint: number[] = [];
  const index: number[] = [];
  quads.forEach((f, q) => {
    const base = position.length / 4;
    const [a, b] = plane(f.map((i) => verts[i]));
    const hue = 2 * Math.PI * (q < model.faces.length * (how === 'prism' ? 2 : 1) ? (how === 'prism' ? (q % 2) * 0.6 : 0) : 0.3);
    f.forEach((i) => {
      position.push(...verts[i]);
      tangentU.push(...a);
      tangentV.push(...b);
      tint.push(Math.cos(hue), Math.sin(hue), 1);
    });
    for (let i = 1; i + 1 < f.length; i++) index.push(base, base + i, base + i + 1);
  });
  return {
    surface: {
      position: new Float32Array(position),
      tangentU: new Float32Array(tangentU),
      tangentV: new Float32Array(tangentV),
      tint: new Float32Array(tint),
      index: new Uint32Array(index),
    },
    segments: {
      ends: new Float32Array(lines.flatMap(([a, b]) => [...verts[a], ...verts[b]])),
      tint: new Float32Array(lines.length),
    },
    faces: model.faces.length,
  };
}

/** Two perpendicular unit directions spanning a flat polygon. */
export function plane(pts: number[][]): [number[], number[]] {
  const sub = (p: number[], q: number[]) => p.map((x, i) => x - q[i]);
  const unit = (p: number[]) => {
    const l = Math.hypot(...p);
    return l > 1e-12 ? p.map((x) => x / l) : p.map(() => 0);
  };
  const a = unit(sub(pts[1], pts[0]));
  let best = [0, 0, 0, 0];
  for (let i = 2; i < pts.length; i++) {
    const d = sub(pts[i], pts[0]);
    const t = d.reduce((s, x, k) => s + x * a[k], 0);
    const r = d.map((x, k) => x - t * a[k]);
    if (Math.hypot(...r) > Math.hypot(...best)) best = r;
  }
  return [a, unit(best)];
}

/** Edges worth drawing: borders and creases, not the triangulation of smooth areas. */
function featureEdges(m: Model) {
  const normal = m.faces.map((f) => {
    const [a, b] = plane(f.map((i) => m.verts[i].slice(0, 3)));
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  });
  const sides = new Map<string, number[]>();
  m.faces.forEach((f, i) =>
    f.forEach((a, k) => {
      const b = f[(k + 1) % f.length];
      const id = a < b ? `${a},${b}` : `${b},${a}`;
      (sides.get(id) ?? sides.set(id, []).get(id)!).push(i);
    }),
  );
  const sharp: [number, number][] = [];
  const corners = new Set<number>();
  for (const [id, fs] of sides) {
    const crease =
      m.verts[0].length === 4 ||
      fs.length !== 2 ||
      Math.abs(normal[fs[0]].reduce((s, x, k) => s + x * normal[fs[1]][k], 0)) < 0.92;
    if (!crease) continue;
    const [a, b] = id.split(',').map(Number);
    sharp.push([a, b]);
    corners.add(a).add(b);
  }
  return { sharp, corners };
}
