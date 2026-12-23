import { identity, PLANES, rotatePlane } from '../math/mat4d';
import { project, toView4, type View4 } from '../math/view4d';
import { defaultParams, ITEMS } from '../shapes/catalog';
import type { Everyday } from '../shapes/everyday';
import { FIELD_INSIDE } from '../shapes/fields';

/** Lines are x, y, x, y, w per segment; fields are a square of 0–1 values; pictures are RGBA. */
export type Thumb = { id: string; lines?: Float32Array; field?: Float32Array; picture?: Uint8ClampedArray<ArrayBuffer> };

const LIGHTER: Record<string, Record<string, string | number>> = {
  omni: { diagram: '4,3,3:1111' },
  runc: { diagram: '3,4,3:1001' },
  hopf: { rings: 3, per: 10 },
  flow: { length: 5000 },
  flake: { depth: 3 },
  calabi: { n: 4 },
};
const MAX = 2600;

self.onmessage = (e: MessageEvent<string>) => {
  const item = ITEMS.get(e.data)!;
  const shape = item.build({ ...defaultParams(item), ...LIGHTER[item.id] });
  const rot = identity();
  for (const p of PLANES) rotatePlane(rot, p.a, p.b, ((item.look?.turn?.[p.id] ?? 0) * Math.PI) / 180);
  rotatePlane(rot, 0, 3, 0.35);
  rotatePlane(rot, 0, 2, 0.5);
  rotatePlane(rot, 1, 2, -0.4);

  if (shape.solid) {
    const picture = portrait(shape.solid);
    postMessage({ id: item.id, picture } satisfies Thumb, { transfer: [picture.buffer] });
    return;
  }
  if (shape.field) {
    const N = 72;
    const inside = FIELD_INSIDE[shape.field.key];
    const field = new Float32Array(N * N);
    const m = rot;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const [x, y] = [((i + 0.5) / N) * 2 - 1, 1 - ((j + 0.5) / N) * 2].map((v) => v * shape.field!.bound * 0.92);
        const p = [0, 1, 2, 3].map((k) => m[k] * x + m[4 + k] * y);
        field[j * N + i] = inside(p, shape.field!.uniforms);
      }
    postMessage({ id: item.id, field } satisfies Thumb, { transfer: [field.buffer] });
    return;
  }

  const poly = shape.polytope;
  const ends = poly ? new Float32Array(poly.edges.flatMap(([a, b]) => [...poly.verts[a], ...poly.verts[b]])) : shape.segments!.ends;
  const total = ends.length / 8;
  const skip = Math.max(1, Math.ceil(total / MAX));
  const view: View4 = { rot, projection: item.look?.projection ?? 'perspective', eye: item.look?.eye ?? 2, invert: 0, invertCentre: 0 };
  const lines = new Float32Array(Math.ceil(total / skip) * 5);
  let reach = 0;
  let k = 0;
  for (let i = 0; i < total; i += skip) {
    const q = toView4(view, ends[i * 8], ends[i * 8 + 1], ends[i * 8 + 2], ends[i * 8 + 3]);
    const r = toView4(view, ends[i * 8 + 4], ends[i * 8 + 5], ends[i * 8 + 6], ends[i * 8 + 7]);
    const a = project(view, q);
    const b = project(view, r);
    if (Math.max(Math.hypot(a[0], a[1]), Math.hypot(b[0], b[1])) > 1.9) continue;
    lines.set([a[0], a[1], b[0], b[1], (q[3] + r[3]) / 2], k);
    k += 5;
    reach = Math.max(reach, Math.hypot(a[0], a[1]));
  }
  for (let i = 0; i < k; i++) if (i % 5 !== 4) lines[i] /= reach;
  const out = lines.slice(0, k);
  postMessage({ id: item.id, lines: out } satisfies Thumb, { transfer: [out.buffer] });
};

/** A small ray-marched likeness of the slice at w = 0, seen from where the stage camera starts. */
function portrait(solid: Everyday) {
  const N = 80;
  const out = new Uint8ClampedArray(N * N * 4);
  const [cy, sy, cp, sp] = [Math.cos(0.55), Math.sin(0.55), Math.cos(0.28), Math.sin(0.28)];
  const back = [sy * cp, sp, cy * cp];
  const right = [cy, 0, -sy];
  const up = [-sy * sp, cp, -cy * sp];
  const R = solid.reach;
  const at = (a: number, b: number, c: number): [number, number, number, number] => [0, 1, 2].map((k) => right[k] * a + up[k] * b + back[k] * c).concat(0) as [number, number, number, number];
  /** March straight in and return the lit colour of the first thing met, if any. */
  const look = (f: (p: [number, number, number, number]) => number, colour: (p: [number, number, number, number]) => string, x: number, y: number) => {
    let depth = R;
    let d = 1;
    for (let n = 0; n < 60 && depth > -R && d > 0.004; n++) depth -= d = f(at(x, y, depth));
    if (d > 0.02) return null;
    const h = 0.01;
    const g = [f(at(x + h, y, depth)), f(at(x, y + h, depth)), f(at(x, y, depth + h))].map((v) => v - d);
    const lit = 0.62 + 0.5 * Math.max(0, (-0.5 * g[0] + 0.65 * g[1] + 0.57 * g[2]) / (Math.hypot(...g) || 1));
    const hex = colour(at(x, y, depth));
    return [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) * lit);
  };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = (((i + 0.5) / N) * 2 - 1) * R;
      const y = (1 - ((j + 0.5) / N) * 2) * R;
      let c = look((p) => solid.distance(p), (p) => solid.colour(p), x, y);
      let a = c ? 255 : 0;
      if (solid.seeThrough) {
        const film = look((p) => solid.toFilm(0, p), () => solid.filmColour(0), x, y);
        if (film) [c, a] = [film.map((v, k) => (c ? 0.55 * c[k] + 0.45 * v : v)), Math.max(a, 170)];
      }
      if (c) out.set([...c, a], (j * N + i) * 4);
    }
  return out;
}
