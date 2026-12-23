import * as THREE from 'three';
import { cellCentres } from '../shapes/coxeter';
import { kindHues } from '../shapes/hues';
import { plane } from '../shapes/import';
import type { Polytope, Shape } from '../shapes/types';

const f32 = (a: number[] | Float32Array, size: number) => new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), size);
const inst = (a: Float32Array, size: number) => new THREE.InstancedBufferAttribute(a, size);

/** Tube cross-sections along x ∈ [0, 1]; y and z hold cos and sin of the angle round it. */
export function tubeGeometry(ends: Float32Array, tint: Float32Array, centres: Float32Array | null, along: number, round: number) {
  const g = new THREE.InstancedBufferGeometry();
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= along; i++) {
    for (let j = 0; j < round; j++) {
      const a = (2 * Math.PI * j) / round;
      pos.push(i / along, Math.cos(a), Math.sin(a));
      if (i < along) {
        const p = i * round + j;
        const q = i * round + ((j + 1) % round);
        idx.push(p, q, p + round, q, q + round, p + round);
      }
    }
  }
  g.setAttribute('position', f32(pos, 3));
  g.setIndex(idx);
  const both = new THREE.InstancedInterleavedBuffer(ends, 8);
  g.setAttribute('iA', new THREE.InterleavedBufferAttribute(both, 4, 0));
  g.setAttribute('iB', new THREE.InterleavedBufferAttribute(both, 4, 4));
  g.setAttribute('iC', inst(centres ?? new Float32Array(tint.length * 4), 4));
  g.setAttribute('iTint', inst(tint, 1));
  g.instanceCount = tint.length;
  return g;
}

export function ballGeometry(position: Float32Array, tint: Float32Array) {
  const n = tint.length;
  const ball = new THREE.IcosahedronGeometry(1, n < 800 ? 3 : n < 4000 ? 2 : 1);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', ball.getAttribute('position'));
  g.setAttribute('iA', inst(position, 4));
  g.setAttribute('iTint', inst(tint, 1));
  g.instanceCount = n;
  return g;
}

/** How finely to cut each flat face so it can bend in curved projections. */
function fineness(triangles: number) {
  return Math.max(1, Math.min(16, Math.floor(Math.sqrt(70000 / Math.max(1, triangles)))));
}

/**
 * Faces as fans of triangles, each cut into n² smaller ones. With `perCell`
 * every cell gets its own copy of its faces, so cells can shrink apart.
 */
export function faceGeometry(p: Polytope, perCell: boolean) {
  const uses: [number, number][] = perCell ? p.cells.flatMap((c, i) => c.map((f) => [f, i] as [number, number])) : p.faces.map((_, f) => [f, -1]);
  const fans = uses.reduce((s, [f]) => s + (p.faces[f].length === 3 ? 1 : p.faces[f].length), 0);
  const n = fineness(fans);
  const per = ((n + 1) * (n + 2)) / 2;
  const pos = new Float32Array(fans * per * 4);
  const tu = new Float32Array(fans * per * 4);
  const tv = new Float32Array(fans * per * 4);
  const cell = new Float32Array(fans * per * 4);
  const tint = new Float32Array(fans * per * 3);
  const index = new Uint32Array(fans * n * n * 3);
  const centres = perCell ? cellCentres(p) : [];
  const faceHue = kindHues(p.faceKind);
  const cellHue = kindHues(p.cellKind);
  let v = 0;
  let k = 0;
  for (const [f, c] of uses) {
    const loop = p.faces[f];
    const pts = loop.map((i) => p.verts[i]);
    const [a, b] = plane(pts);
    const mid = [0, 1, 2, 3].map((x) => pts.reduce((s, q) => s + q[x], 0) / pts.length);
    const hue = 2 * Math.PI * (c >= 0 ? cellHue.get(p.cellKind[c])! : faceHue.get(p.faceKind[f])!);
    const tris = pts.length === 3 ? [pts] : pts.map((q, i) => [mid, q, pts[(i + 1) % pts.length]]);
    for (const [A, B, C] of tris) {
      const base = v;
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= n - i; j++, v++) {
          const s = i / n;
          const t = j / n;
          for (let x = 0; x < 4; x++) {
            pos[v * 4 + x] = A[x] + (B[x] - A[x]) * s + (C[x] - A[x]) * t;
            tu[v * 4 + x] = a[x];
            tv[v * 4 + x] = b[x];
            cell[v * 4 + x] = c >= 0 ? centres[c][x] : 0;
          }
          tint[v * 3] = Math.cos(hue);
          tint[v * 3 + 1] = Math.sin(hue);
          tint[v * 3 + 2] = 1;
        }
      }
      const at = (i: number, j: number) => base + i * (n + 1) - (i * (i - 1)) / 2 + j;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n - i; j++) {
          index[k++] = at(i, j);
          index[k++] = at(i + 1, j);
          index[k++] = at(i, j + 1);
          if (j < n - i - 1) {
            index[k++] = at(i + 1, j);
            index[k++] = at(i + 1, j + 1);
            index[k++] = at(i, j + 1);
          }
        }
      }
    }
  }
  return faceBuffers(pos, tu, tv, cell, tint, index);
}

function faceBuffers(pos: Float32Array, tu: Float32Array, tv: Float32Array, cell: Float32Array, tint: Float32Array, index: Uint32Array) {
  const g = new THREE.BufferGeometry();
  // three.js sizes draw calls from `position`; the shader reads aPos.
  g.setAttribute('position', f32(pos, 4));
  g.setAttribute('aPos', g.getAttribute('position'));
  g.setAttribute('aTu', f32(tu, 4));
  g.setAttribute('aTv', f32(tv, 4));
  g.setAttribute('aCell', f32(cell, 4));
  g.setAttribute('aTint', f32(tint, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export function surfaceGeometry(s: NonNullable<Shape['surface']>) {
  // For these aCell has no cell to hold; its first number marks the vertices that uShift carries along.
  const cell = new Float32Array(s.position.length);
  for (const { firstVertex, vertices, moves } of s.sheets ?? []) if (moves) for (let i = 0; i < vertices; i++) cell[(firstVertex + i) * 4] = 1;
  return faceBuffers(s.position, s.tangentU, s.tangentV, cell, s.tint, s.index);
}

export function polytopeEdges(p: Polytope, perCell: boolean) {
  const hue = kindHues(p.edgeKind);
  const uses: [number, number][] = [];
  if (perCell) {
    const nv = p.verts.length;
    const id = new Map(p.edges.map(([a, b], e) => [a < b ? a * nv + b : b * nv + a, e]));
    p.cells.forEach((c, i) => {
      const mine = new Set<number>();
      for (const f of c) {
        const loop = p.faces[f];
        loop.forEach((a, k) => {
          const b = loop[(k + 1) % loop.length];
          mine.add(id.get(a < b ? a * nv + b : b * nv + a)!);
        });
      }
      for (const e of mine) uses.push([e, i]);
    });
  } else p.edges.forEach((_, e) => uses.push([e, -1]));
  const ends = new Float32Array(uses.length * 8);
  const tint = new Float32Array(uses.length);
  const centres = perCell ? new Float32Array(uses.length * 4) : null;
  const mid = perCell ? cellCentres(p) : [];
  uses.forEach(([e, c], i) => {
    ends.set(p.verts[p.edges[e][0]], i * 8);
    ends.set(p.verts[p.edges[e][1]], i * 8 + 4);
    tint[i] = hue.get(p.edgeKind[e])!;
    centres?.set(mid[c], i * 4);
  });
  return { ends, tint, centres };
}
