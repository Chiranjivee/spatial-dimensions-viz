import type { Polytope } from './types';
import { wythoff } from './coxeter';

const PHI = (1 + Math.sqrt(5)) / 2;
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];

/**
 * The 120 corners of the 600-cell as exact numbers (p + q√5)/4 per coordinate.
 * The first 24 are the corners of a 24-cell hidden inside it.
 */
export function icosians(): { p: number[]; q: number[]; v: number[] }[] {
  const out: { p: number[]; q: number[]; v: number[] }[] = [];
  const push = (p: number[], q: number[]) => out.push({ p, q, v: p.map((x, i) => (x + q[i] * Math.sqrt(5)) / 4) });
  for (let i = 0; i < 4; i++) {
    for (const s of [4, -4]) push([0, 1, 2, 3].map((k) => (k === i ? s : 0)), [0, 0, 0, 0]);
  }
  for (let b = 0; b < 16; b++) push([0, 1, 2, 3].map((k) => (b & (1 << k) ? 2 : -2)), [0, 0, 0, 0]);
  // Even permutations of ½(±φ, ±1, ±1/φ, 0).
  const base: [number, number][] = [
    [1, 1],
    [2, 0],
    [-1, 1],
    [0, 0],
  ];
  for (let a = 0; a < 4; a++)
    for (let b = 0; b < 4; b++)
      for (let c = 0; c < 4; c++) {
        const d = 6 - a - b - c;
        if (new Set([a, b, c]).size < 3) continue;
        const perm = [a, b, c, d];
        let inversions = 0;
        for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (perm[i] > perm[j]) inversions++;
        if (inversions % 2) continue;
        for (let s = 0; s < 8; s++) {
          const p = [0, 0, 0, 0];
          const q = [0, 0, 0, 0];
          perm.forEach((slot, i) => {
            const sign = s & (1 << i) ? -1 : 1;
            p[slot] = sign * base[i][0];
            q[slot] = sign * base[i][1];
          });
          push(p, q);
        }
      }
  return out;
}

/** Cut corners off the 600-cell; each cut leaves a new cell where the corner's neighbours were. */
function diminish(removed: Set<number>): Polytope {
  const all = icosians().map((r) => r.v);
  const near = all.map((a) => all.map((b) => Math.abs(dot(a, b) - PHI / 2) < 1e-6));
  const keep = all.map((_, i) => i).filter((i) => !removed.has(i));
  const slot = new Map(keep.map((v, i) => [v, i]));

  const edges: [number, number][] = [];
  const edgeKind: number[] = [];
  const faces: number[][] = [];
  const faceKind: number[] = [];
  const cells: number[][] = [];
  const cellKind: number[] = [];
  const faceId = new Map<string, number>();

  for (const a of keep) {
    for (const b of keep) {
      if (b <= a || !near[a][b]) continue;
      edges.push([slot.get(a)!, slot.get(b)!]);
      edgeKind.push(0);
      for (const c of keep) {
        if (c <= b || !near[a][c] || !near[b][c]) continue;
        faceId.set([a, b, c].join(), faces.length);
        faces.push([a, b, c].map((v) => slot.get(v)!));
        faceKind.push(0);
      }
    }
  }
  const triangle = (...t: number[]) => faceId.get(t.sort((x, y) => x - y).join());

  // Tetrahedra that kept all four corners.
  for (const a of keep)
    for (const b of keep) {
      if (b <= a || !near[a][b]) continue;
      for (const c of keep) {
        if (c <= b || !near[a][c] || !near[b][c]) continue;
        for (const d of keep) {
          if (d <= c || !near[a][d] || !near[b][d] || !near[c][d]) continue;
          cells.push([triangle(a, b, c)!, triangle(a, b, d)!, triangle(a, c, d)!, triangle(b, c, d)!]);
          cellKind.push(0);
        }
      }
    }

  // Where two removed corners were joined, their cells meet in a pentagon.
  const pentagon = new Map<string, number>();
  for (const r of removed)
    for (const s of removed) {
      if (s <= r || !near[r][s]) continue;
      const ring = keep.filter((v) => near[v][r] && near[v][s]);
      const loop = [ring.shift()!];
      while (ring.length) loop.push(...ring.splice(ring.findIndex((v) => near[v][loop[loop.length - 1]]), 1));
      pentagon.set(`${r},${s}`, faces.length);
      faces.push(loop.map((v) => slot.get(v)!));
      faceKind.push(1);
    }
  for (const r of removed) {
    const ring = keep.filter((v) => near[v][r]);
    const cell: number[] = [];
    for (const a of ring)
      for (const b of ring)
        for (const c of ring) {
          if (a < b && b < c) {
            const f = triangle(a, b, c);
            if (f !== undefined) cell.push(f);
          }
        }
    for (const [k, f] of pentagon) if (k.split(',').map(Number).includes(r)) cell.push(f);
    cells.push(cell);
    cellKind.push(1);
  }
  return { verts: keep.map((i) => all[i]), edges, faces, cells, edgeKind, faceKind, cellKind };
}

/** 600-cell minus the 24 corners of a 24-cell: 24 icosahedra and 120 tetrahedra. */
export const snub24 = () => diminish(new Set(Array.from({ length: 24 }, (_, i) => i)));

/** 600-cell minus two linked rings of ten corners. The only uniform 4D shape no kaleidoscope can make. */
export function grandAntiprism(): Polytope {
  const v = icosians().map((r) => r.v);
  const a = v[0];
  const b = v.find((x) => Math.abs(dot(a, x) - PHI / 2) < 1e-6)!;
  const along = dot(a, b);
  const c = b.map((x, i) => (x - along * a[i]) / Math.sqrt(1 - along * along));
  const removed = new Set<number>();
  v.forEach((x, i) => {
    const inPlane = dot(x, a) ** 2 + dot(x, c) ** 2;
    if (inPlane > 1 - 1e-6 || inPlane < 1e-6) removed.add(i);
  });
  return diminish(removed);
}

/**
 * The 240 roots of the 8D lattice E₈, folded to 4D as two 600-cells in the
 * golden ratio, with the 6,720 edges they have in eight dimensions.
 */
export function e8(): { verts: number[][]; edges: [number, number][]; edgeKind: number[] } {
  const u = icosians();
  // Multiply by σ = (1 − √5)/2 for the small copy: (p + q√5)σ = ((p − 5q) + (q − p)√5)/2.
  const roots = [
    ...u,
    ...u.map(({ p, q }) => {
      const p2 = p.map((x, i) => (x - 5 * q[i]) / 2);
      const q2 = p.map((x, i) => (q[i] - x) / 2);
      return { p: p2, q: q2, v: p2.map((x, i) => (x + q2[i] * Math.sqrt(5)) / 4) };
    }),
  ];
  const edges: [number, number][] = [];
  const edgeKind: number[] = [];
  for (let i = 0; i < 240; i++)
    for (let j = i + 1; j < 240; j++) {
      const A = roots[i];
      const B = roots[j];
      // A·B = (a + b√5)/16; the eight-dimensional inner product is a + b.
      let a = 0;
      let b = 0;
      for (let k = 0; k < 4; k++) {
        a += A.p[k] * B.p[k] + 5 * A.q[k] * B.q[k];
        b += A.p[k] * B.q[k] + A.q[k] * B.p[k];
      }
      if (a + b === 8) {
        edges.push([i, j]);
        edgeKind.push(i < 120 ? (j < 120 ? 0 : 1) : 2);
      }
    }
  return { verts: roots.map((r) => r.v), edges, edgeKind };
}

/** Schläfli and Hess's ten regular star polytopes, by symbol. */
export const STARS: { value: string; label: string }[] = [
  { value: '5/2,5,3', label: 'Small stellated 120-cell' },
  { value: '5,5/2,5', label: 'Great 120-cell' },
  { value: '5,3,5/2', label: 'Grand 120-cell' },
  { value: '5/2,3,5', label: 'Great stellated 120-cell' },
  { value: '5/2,5,5/2', label: 'Grand stellated 120-cell' },
  { value: '3,5,5/2', label: 'Icosahedral 120-cell' },
  { value: '5,5/2,3', label: 'Great grand 120-cell' },
  { value: '3,5/2,5', label: 'Great icosahedral 120-cell' },
  { value: '3,3,5/2', label: 'Grand 600-cell' },
  { value: '5/2,3,3', label: 'Great grand stellated 120-cell' },
];
export const starPolytope = (symbol: string) =>
  wythoff({ branches: symbol.split(',') as [string, string, string], rings: [true, false, false, false] });

/** Shrunken copies of a shape at its own corners, over and over. */
export function flake(base: Polytope, ratio: number, depth: number) {
  let centres: number[][] = [[0, 0, 0, 0]];
  let size = 1;
  const firstCopy: number[] = [0];
  let owner = firstCopy;
  for (let d = 0; d < depth; d++) {
    const next: number[][] = [];
    const nextOwner: number[] = [];
    centres.forEach((c, ci) =>
      base.verts.forEach((v, vi) => {
        next.push(v.map((x, k) => c[k] + x * size * (1 - ratio)));
        nextOwner.push(d === 0 ? vi : owner[ci]);
      }),
    );
    centres = next;
    owner = nextOwner;
    size *= ratio;
  }
  return { centres, size, owner };
}
