import { solve } from '../math/mat4d';
import type { Polytope } from './types';

/**
 * Wythoff's kaleidoscope in 4D. Four mirrors meet at angles π/m; a seed point
 * placed off the "ringed" mirrors is reflected until nothing new appears.
 * Edges, faces and cells are orbits of the seed under subgroups of the mirrors.
 */
export interface Diagram {
  /** Branch labels between neighbouring mirrors, e.g. ['5','3','3'] or ['5/2','5','3']. */
  branches: [string, string, string];
  rings: [boolean, boolean, boolean, boolean];
}

export const parseDiagram = (s: string): Diagram => {
  const [b, r] = s.split(':');
  return {
    branches: b.split(',') as Diagram['branches'],
    rings: [...r].map((c) => c === '1') as Diagram['rings'],
  };
};
export const formatDiagram = (d: Diagram) => `${d.branches.join(',')}:${d.rings.map((r) => (r ? 1 : 0)).join('')}`;

const fraction = (s: string): [number, number] => {
  const [n, d] = s.split('/').map(Number);
  return [n, d || 1];
};

const PAIRS: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [0, 2],
  [0, 3],
  [1, 3],
];

export function wythoff(d: Diagram): Polytope {
  if (!d.rings.some(Boolean)) throw new Error('Ring at least one mirror');

  // m[i][j]: mirrors i and j meet at π·den/num.
  const order = Array.from({ length: 4 }, () => Array<[number, number]>(4).fill([2, 1]));
  d.branches.forEach((b, i) => (order[i][i + 1] = order[i + 1][i] = fraction(b)));

  // Mirror normals from their Gram matrix, by Cholesky. It exists only for finite groups.
  const N = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j <= i; j++) {
      const g = i === j ? 1 : -Math.cos((Math.PI * order[i][j][1]) / order[i][j][0]);
      let s = g;
      for (let k = 0; k < j; k++) s -= N[i][k] * N[j][k];
      if (i === j) {
        if (s < 1e-9) throw new Error('These mirrors never close up into a finite shape');
        N[i][i] = Math.sqrt(s);
      } else N[i][j] = s / N[j][j];
    }
  }

  // The seed sits on every plain mirror, and one unit off every ringed one.
  let seed = solve(N, d.rings.map((r) => (r ? 1 : 0)))!;
  const len = Math.hypot(...seed);
  seed = seed.map((x) => x / len);

  // Vertices, and what each mirror does to them.
  const verts: number[][] = [seed];
  const perm: number[][] = [[], [], [], []];
  const key = (v: number[]) => v.map((x) => Math.round(x * 1e5) + 0).join();
  const seen = new Map([[key(seed), 0]]);
  for (let i = 0; i < verts.length; i++) {
    const v = verts[i];
    for (let g = 0; g < 4; g++) {
      const n = N[g];
      const t = 2 * (v[0] * n[0] + v[1] * n[1] + v[2] * n[2] + v[3] * n[3]);
      const r = [v[0] - t * n[0], v[1] - t * n[1], v[2] - t * n[2], v[3] - t * n[3]];
      const k = key(r);
      let id = seen.get(k);
      if (id === undefined) {
        id = verts.length;
        verts.push(r);
        seen.set(k, id);
        if (id > 60000) throw new Error('This shape has too many corners to draw');
      }
      perm[g][i] = id;
    }
  }
  const nv = verts.length;

  // Edges: the seed joined to its image in each ringed mirror.
  const edges: [number, number][] = [];
  const edgeKind: number[] = [];
  const edgeSeen = new Set<number>();
  for (let g = 0; g < 4; g++) {
    if (!d.rings[g]) continue;
    const start = edges.length;
    const push = (a: number, b: number) => {
      const k = a < b ? a * nv + b : b * nv + a;
      if (edgeSeen.has(k)) return;
      edgeSeen.add(k);
      edges.push([a, b]);
      edgeKind.push(g);
    };
    push(0, perm[g][0]);
    for (let i = start; i < edges.length; i++) {
      for (let h = 0; h < 4; h++) push(perm[h][edges[i][0]], perm[h][edges[i][1]]);
    }
  }

  // Faces: the seed's orbit under two mirrors. Three corners pin a face down.
  const faces: number[][] = [];
  const faceKind: number[] = [];
  const facePerm: number[][] = [[], [], [], []];
  const faceSeen = new Map<number, number>();
  const faceKey = (loop: number[]) => {
    let a = Infinity;
    let b = Infinity;
    let c = Infinity;
    for (const v of loop) {
      if (v < a) [a, b, c] = [v, a, b];
      else if (v < b) [b, c] = [v, b];
      else if (v < c) c = v;
    }
    return (a * nv + b) * nv + c;
  };
  const baseFace = new Map<string, number>();
  PAIRS.forEach(([i, j], kind) => {
    const [m] = order[i][j];
    if (m === 2 ? !(d.rings[i] && d.rings[j]) : !(d.rings[i] || d.rings[j])) return;
    const loop: number[] = [];
    for (let n = 0; n < 2 * m; n++) {
      let v = 0;
      for (let t = n - 1; t >= 0; t--) v = perm[t % 2 ? j : i][v];
      if (loop[loop.length - 1] !== v) loop.push(v);
    }
    while (loop.length > 1 && loop[loop.length - 1] === loop[0]) loop.pop();
    const start = faces.length;
    const push = (f: number[]) => {
      const k = faceKey(f);
      let id = faceSeen.get(k);
      if (id === undefined) {
        id = faces.length;
        faceSeen.set(k, id);
        faces.push(f);
        faceKind.push(kind);
      }
      return id;
    };
    baseFace.set(`${i}${j}`, push(loop));
    for (let f = start; f < faces.length; f++) {
      for (let g = 0; g < 4; g++) facePerm[g][f] = push(faces[f].map((v) => perm[g][v]));
    }
  });

  // Cells: the faces reached with three mirrors. Two faces pin a cell down.
  const cells: number[][] = [];
  const cellKind: number[] = [];
  const cellSeen = new Set<number>();
  const cellKey = (c: number[]) => {
    let a = Infinity;
    let b = Infinity;
    for (const f of c) {
      if (f < a) [a, b] = [f, a];
      else if (f < b) b = f;
    }
    return a * faces.length + b;
  };
  for (let omit = 0; omit < 4; omit++) {
    const trio = [0, 1, 2, 3].filter((g) => g !== omit);
    if (!isSolid(trio, order, d.rings)) continue;
    const base = new Set<number>();
    for (const i of trio) for (const j of trio) if (baseFace.has(`${i}${j}`)) base.add(baseFace.get(`${i}${j}`)!);
    for (const f of base) for (const g of trio) base.add(facePerm[g][f]); // grows while iterating
    const start = cells.length;
    const push = (c: number[]) => {
      const k = cellKey(c);
      if (cellSeen.has(k)) return;
      cellSeen.add(k);
      cells.push(c);
      cellKind.push(omit);
    };
    push([...base]);
    for (let c = start; c < cells.length; c++) {
      for (let g = 0; g < 4; g++) push(cells[c].map((f) => facePerm[g][f]));
    }
  }

  return { verts, edges, faces, cells, edgeKind, faceKind, cellKind };
}

/** Three mirrors give a 3D cell only if every linked group of them holds a ring. */
function isSolid(trio: number[], order: [number, number][][], rings: boolean[]): boolean {
  const left = new Set(trio);
  while (left.size) {
    const group = [left.values().next().value as number];
    left.delete(group[0]);
    for (const i of group) for (const j of [...left]) if (order[i][j][0] > 2) (group.push(j), left.delete(j));
    if (!group.some((i) => rings[i])) return false;
  }
  return true;
}

const REGULAR: Record<string, [string, string]> = {
  '3,3,3': ['5-cell', '5-cell'],
  '4,3,3': ['tesseract', '16-cell'],
  '3,4,3': ['24-cell', '24-cell'],
  '5,3,3': ['120-cell', '600-cell'],
};
const OPERATIONS: Record<string, [string, 0 | 1]> = {
  '1000': ['', 0],
  '0001': ['', 1],
  '0100': ['rectified', 0],
  '0010': ['rectified', 1],
  '1100': ['truncated', 0],
  '0011': ['truncated', 1],
  '0110': ['bitruncated', 0],
  '1010': ['cantellated', 0],
  '0101': ['cantellated', 1],
  '1001': ['runcinated', 0],
  '1110': ['cantitruncated', 0],
  '0111': ['cantitruncated', 1],
  '1101': ['runcitruncated', 0],
  '1011': ['runcitruncated', 1],
  '1111': ['omnitruncated', 0],
};
const SOLIDS: Record<string, string[]> = {
  // Indexed by rings read as a binary number, first mirror highest.
  '3,3': ['', 'tetrahedron', 'octahedron', 'truncated tetrahedron', 'tetrahedron', 'cuboctahedron', 'truncated tetrahedron', 'truncated octahedron'],
  '4,3': ['', 'octahedron', 'cuboctahedron', 'truncated octahedron', 'cube', 'rhombicuboctahedron', 'truncated cube', 'truncated cuboctahedron'],
  '5,3': ['', 'icosahedron', 'icosidodecahedron', 'truncated icosahedron', 'dodecahedron', 'rhombicosidodecahedron', 'truncated dodecahedron', 'truncated icosidodecahedron'],
};

export function diagramName(d: Diagram): string {
  const symbol = d.branches.join(',');
  const rings = d.rings.map((r) => (r ? 1 : 0)).join('');
  if (REGULAR[symbol]) {
    const [op, dual] = OPERATIONS[rings];
    const name = `${op} ${REGULAR[symbol][dual]}`.trim();
    return name[0].toUpperCase() + name.slice(1);
  }
  const solids = SOLIDS[d.branches.slice(0, 2).join()];
  if (d.branches[2] === '2' && solids) {
    const solid = solids[parseInt(rings.slice(0, 3), 2)];
    return solid ? `${solid[0].toUpperCase()}${solid.slice(1)} prism` : 'Flat shape';
  }
  return `{${symbol}}`;
}

/** Swap corners for cells and edges for faces: the polar reciprocal in the unit 3-sphere. */
export function dual(p: Polytope): Polytope {
  const poles = cellPoles(p);
  const verts = poles.map((n) => [...n]);
  const reach = Math.max(...verts.map((v) => Math.hypot(...v)));
  for (const v of verts) for (let i = 0; i < 4; i++) v[i] /= reach;

  // Each face separates two cells, giving a dual edge.
  const sides: number[][] = p.faces.map(() => []);
  p.cells.forEach((c, i) => c.forEach((f) => sides[f].push(i)));
  const edges = sides.map((s) => [s[0], s[1]] as [number, number]);

  // Walking round an edge from cell to cell gives a dual face.
  const { edgeFaces } = incidence(p);
  const faces = edgeFaces.map((around) => {
    const loop: number[] = [];
    const left = new Set(around);
    let f = around[0];
    let cell = sides[f][0];
    while (left.size) {
      loop.push(cell);
      left.delete(f);
      cell = sides[f][0] === cell ? sides[f][1] : sides[f][0];
      const next = [...left].find((g) => sides[g].includes(cell));
      if (next === undefined) break;
      f = next;
    }
    return loop;
  });

  // The edges at one corner become the faces of a dual cell.
  const cells: number[][] = p.verts.map(() => []);
  p.edges.forEach(([a, b], e) => (cells[a].push(e), cells[b].push(e)));
  return { verts, edges, faces, cells, edgeKind: [...p.faceKind], faceKind: [...p.edgeKind], cellKind: p.verts.map(() => 0) };
}

/** Which edges bound each face, and which faces meet at each edge. */
export function incidence(p: Polytope) {
  const nv = p.verts.length;
  const id = new Map<number, number>();
  p.edges.forEach(([a, b], e) => id.set(a < b ? a * nv + b : b * nv + a, e));
  const edgeFaces: number[][] = p.edges.map(() => []);
  const faceEdges = p.faces.map((loop, f) =>
    loop.map((a, i) => {
      const b = loop[(i + 1) % loop.length];
      const e = id.get(a < b ? a * nv + b : b * nv + a)!;
      edgeFaces[e].push(f);
      return e;
    }),
  );
  return { faceEdges, edgeFaces };
}

/** For each cell, the vector n with n·v = 1 on the cell's hyperplane. */
export function cellPoles(p: Polytope): number[][] {
  return p.cells.map((c) => {
    const vs = new Set(c.flatMap((f) => p.faces[f]));
    const A = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    const b = [0, 0, 0, 0];
    for (const i of vs) {
      const v = p.verts[i];
      for (let r = 0; r < 4; r++) {
        b[r] += v[r];
        for (let s = 0; s < 4; s++) A[r][s] += v[r] * v[s];
      }
    }
    return solve(A, b) ?? [0, 0, 0, 0];
  });
}

/** Mean position of each cell's corners. */
export function cellCentres(p: Polytope): number[][] {
  return p.cells.map((c) => {
    const vs = new Set(c.flatMap((f) => p.faces[f]));
    const m = [0, 0, 0, 0];
    for (const i of vs) for (let k = 0; k < 4; k++) m[k] += p.verts[i][k] / vs.size;
    return m;
  });
}
