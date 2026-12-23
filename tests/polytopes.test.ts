import { describe, expect, it } from 'vitest';
import { dual, incidence, parseDiagram, wythoff, diagramName } from '../src/shapes/coxeter';
import { e8, grandAntiprism, icosians, snub24, starPolytope } from '../src/shapes/special';
import type { Polytope } from '../src/shapes/types';

const counts = (p: Polytope) => [p.verts.length, p.edges.length, p.faces.length, p.cells.length];
const make = (s: string) => wythoff(parseDiagram(s));

/** Every face borders two cells, every edge exists, and edges are equally long. */
function expectClosed(p: Polytope, equalEdges = true) {
  const uses = p.faces.map(() => 0);
  p.cells.forEach((c) => c.forEach((f) => uses[f]++));
  expect(new Set(uses)).toEqual(new Set([2]));
  const { faceEdges } = incidence(p);
  expect(faceEdges.flat().every((e) => e !== undefined)).toBe(true);
  // Within a cell, each edge is shared by exactly two of its faces.
  for (const c of p.cells.slice(0, 50)) {
    const n = new Map<number, number>();
    c.forEach((f) => faceEdges[f].forEach((e) => n.set(e, (n.get(e) ?? 0) + 1)));
    expect([...n.values()].every((k) => k === 2)).toBe(true);
  }
  if (equalEdges) {
    const len = p.edges.map(([a, b]) => Math.hypot(...p.verts[a].map((x, i) => x - p.verts[b][i])));
    expect(Math.max(...len) - Math.min(...len)).toBeLessThan(1e-6);
  }
}

describe('uniform polychora', () => {
  // Vertices, edges, faces, cells from the standard tables.
  const known: [string, number[]][] = [
    ['3,3,3:1000', [5, 10, 10, 5]],
    ['4,3,3:1000', [16, 32, 24, 8]],
    ['4,3,3:0001', [8, 24, 32, 16]],
    ['3,4,3:1000', [24, 96, 96, 24]],
    ['3,4,3:0110', [288, 576, 336, 48]],
    ['5,3,3:1000', [600, 1200, 720, 120]],
    ['5,3,3:0001', [120, 720, 1200, 600]],
    ['5,3,3:0010', [720, 3600, 3600, 720]],
    ['5,3,3:1001', [2400, 7200, 7440, 2640]],
    ['5,3,3:1111', [14400, 28800, 17040, 2640]],
    ['5,3,2:1001', [40, 80, 54, 14]],
    ['7,2,5:1001', [35, 70, 47, 12]],
  ];
  it.each(known)('%s has the right number of parts', (s, want) => {
    const p = make(s);
    expect(counts(p)).toEqual(want);
    expectClosed(p);
  });

  it('satisfies Euler for every ringing of every group', () => {
    for (const g of ['3,3,3', '4,3,3', '3,4,3']) {
      for (let r = 1; r < 16; r++) {
        const p = make(`${g}:${r.toString(2).padStart(4, '0')}`);
        const [v, e, f, c] = counts(p);
        expect(v - e + f - c).toBe(0);
        expectClosed(p);
      }
    }
  });

  it('names them', () => {
    expect(diagramName(parseDiagram('5,3,3:1111'))).toBe('Omnitruncated 120-cell');
    expect(diagramName(parseDiagram('4,3,3:0010'))).toBe('Rectified 16-cell');
    expect(diagramName(parseDiagram('5,3,2:1001'))).toBe('Dodecahedron prism');
  });

  it('rejects mirrors that never close up', () => {
    expect(() => make('4,3,4:1000')).toThrow();
  });
});

describe('duals', () => {
  it('swaps the counts and stays closed', () => {
    const p = make('5,3,3:0100');
    const d = dual(p);
    expect(counts(d)).toEqual(counts(p).reverse());
    expectClosed(d, false);
  });
  it('turns the 120-cell into the 600-cell', () => {
    const d = dual(make('5,3,3:1000'));
    expect(counts(d)).toEqual([120, 720, 1200, 600]);
    expect(d.faces.every((f) => f.length === 3)).toBe(true);
    expectClosed(d);
  });
});

describe('special shapes', () => {
  it('snub 24-cell', () => {
    const p = snub24();
    expect(counts(p)).toEqual([96, 432, 480, 144]);
    expectClosed(p);
  });
  it('grand antiprism', () => {
    const p = grandAntiprism();
    expect(counts(p)).toEqual([100, 500, 720, 320]);
    expectClosed(p);
  });
  it('600-cell corners are all unit length and distinct', () => {
    const v = icosians().map((r) => r.v);
    expect(v.length).toBe(120);
    expect(new Set(v.map((x) => x.map((c) => c.toFixed(5)).join())).size).toBe(120);
    v.forEach((x) => expect(Math.hypot(...x)).toBeCloseTo(1, 10));
  });
  it('E8 has 240 roots and 6,720 edges', () => {
    const g = e8();
    expect(g.verts.length).toBe(240);
    expect(g.edges.length).toBe(6720);
    const degree = Array(240).fill(0);
    g.edges.forEach(([a, b]) => (degree[a]++, degree[b]++));
    expect(new Set(degree)).toEqual(new Set([56]));
  });
  // Schläfli–Hess polychora: V, E, F, C.
  const stars: [string, number[]][] = [
    ['5/2,5,3', [120, 1200, 720, 120]],
    ['5,5/2,5', [120, 720, 720, 120]],
    ['5,3,5/2', [120, 720, 720, 120]],
    ['5/2,3,5', [120, 720, 720, 120]],
    ['5/2,5,5/2', [120, 720, 720, 120]],
    ['3,5,5/2', [120, 720, 1200, 120]],
    ['5,5/2,3', [120, 1200, 720, 120]],
    ['3,5/2,5', [120, 720, 1200, 120]],
    ['3,3,5/2', [120, 720, 1200, 600]],
    ['5/2,3,3', [600, 1200, 720, 120]],
  ];
  it.each(stars)('star {%s}', (s, want) => {
    const p = starPolytope(s);
    expect(counts(p)).toEqual(want);
    expectClosed(p);
  });
});
