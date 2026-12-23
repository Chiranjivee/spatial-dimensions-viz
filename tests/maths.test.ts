import { describe, expect, it } from 'vitest';
import { compile, ExpressionError } from '../src/math/expr';
import { determinant, identity, orthonormalize, PLANES, rotateDirections, rotatePlane, scaleAxis } from '../src/math/mat4d';
import { project, toView4, type View4 } from '../src/math/view4d';
import { Slicer } from '../src/render/slicer';
import { CATALOG, defaultParams, ITEMS } from '../src/shapes/catalog';
import { parseDiagram, wythoff } from '../src/shapes/coxeter';
import { FIELD_INSIDE } from '../src/shapes/fields';
import { letterR, lift, parseModel } from '../src/shapes/import';
import type { Polytope } from '../src/shapes/types';

const view = (o: Partial<View4> = {}): View4 => ({ rot: identity(), projection: 'perspective', eye: 2, invert: 0, invertCentre: 0, ...o });
const shapeOf = (p: Polytope) => ({ name: 't', counts: [], polytope: p });

describe('turning', () => {
  it('stays a rotation after thousands of steps', () => {
    const m = identity();
    for (let i = 0; i < 6000; i++) {
      const p = PLANES[i % 6];
      rotatePlane(m, p.a, p.b, 0.013);
      if (i % 50 === 0) orthonormalize(m);
    }
    expect(determinant(orthonormalize(m))).toBeCloseTo(1, 9);
  });
  it('turns the same way whether given a plane or two directions', () => {
    const a = rotatePlane(identity(), 0, 3, 0.7);
    const b = rotateDirections(identity(), [1, 0, 0, 0], [0, 0, 0, 1], 0.7);
    a.forEach((x, i) => expect(b[i]).toBeCloseTo(x, 12));
  });
  it('half a turn through w mirrors a flat 3D object without any reflection', () => {
    const m = rotatePlane(identity(), 0, 3, Math.PI);
    expect(determinant(m)).toBeCloseTo(1, 12);
    const p = toView4(view({ rot: m }), 0.3, 0.4, 0.5, 0);
    [-0.3, 0.4, 0.5, 0].forEach((x, i) => expect(p[i]).toBeCloseTo(x, 12));
  });
  it('two half-turns send every point through the centre', () => {
    const m = rotatePlane(rotatePlane(identity(), 0, 1, Math.PI), 2, 3, Math.PI);
    identity().forEach((x, i) => expect(m[i]).toBeCloseTo(-x, 12));
  });
  it('a mirror flips the determinant', () => expect(determinant(scaleAxis(identity(), 3, -1))).toBeCloseTo(-1, 12));
});

describe('projecting and inverting', () => {
  it('enlarges what is nearer in w', () => {
    const near = project(view(), [0.5, 0, 0, 0.5]);
    const far = project(view(), [0.5, 0, 0, -0.5]);
    expect(near[0]).toBeGreaterThan(0.5);
    expect(far[0]).toBeLessThan(0.5);
  });
  it('keeps the unit 3-sphere on itself for any centre', () => {
    for (const c of [-0.8, -0.3, 0, 0.3, 0.8]) {
      for (const p of [[1, 0, 0, 0], [0, 0, 0, 1], [0, 0, 0, -1], [0.5, 0.5, -0.5, 0.5]]) {
        const q = toView4(view({ invert: 1, invertCentre: c }), p[0], p[1], p[2], p[3]);
        expect(Math.hypot(...q)).toBeCloseTo(1, 9);
      }
    }
  });
  it('swaps inside for outside about the centre', () => {
    const q = toView4(view({ invert: 1 }), 0.25, 0, 0, 0);
    expect(q[0]).toBeCloseTo(4, 9);
  });
});

describe('slicing', () => {
  const slice = (p: Polytope, c = 0, v = view()) => {
    const s = new Slicer(shapeOf(p));
    s.compute(v, c);
    return s;
  };
  /** Area of the slice surface and the volume it encloses, by the divergence theorem. */
  function measure(s: Slicer) {
    let area = 0;
    let volume = 0;
    const t = s.triangles.data;
    for (let i = 0; i < s.triangles.length; i += 12) {
      const [a, b, c] = [0, 4, 8].map((k) => [t[i + k], t[i + k + 1], t[i + k + 2]]);
      const u = b.map((x, k) => x - a[k]);
      const w = c.map((x, k) => x - a[k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      area += Math.hypot(...n) / 2;
      volume += Math.abs(n[0] * a[0] + n[1] * a[1] + n[2] * a[2]) / 6; // the slices tested all hold the origin
    }
    return { area, volume };
  }
  const cube = wythoff(parseDiagram('4,3,3:1000'));

  it('cuts a tesseract straight across into a cube', () => {
    const s = slice(cube);
    expect(s.segments.length / 8).toBe(12);
    const { area, volume } = measure(s);
    expect(area).toBeCloseTo(6, 5); // unit circumradius means unit edges
    expect(volume).toBeCloseTo(1, 5);
  });
  it('cuts a tesseract corner-on through the middle into an octahedron', () => {
    // Bring a corner onto the w axis.
    const m = identity();
    const v = cube.verts[0];
    const flat = Math.hypot(v[0], v[1], v[2]);
    rotateDirections(m, [v[0] / flat, v[1] / flat, v[2] / flat, 0], [0, 0, 0, 1], Math.PI / 2 - Math.atan2(v[3], flat));
    const s = slice(cube, 1e-6, view({ rot: m }));
    // Edge √2, so volume (√2 / 3)·(√2)³ = 4/3 and area 2√3·2.
    const { area, volume } = measure(s);
    expect(volume).toBeCloseTo(4 / 3, 4);
    expect(area).toBeCloseTo(4 * Math.sqrt(3), 4);
  });
  it('makes closed solids from bigger shapes at odd angles', () => {
    const m = identity();
    PLANES.forEach((p, i) => rotatePlane(m, p.a, p.b, 0.3 + 0.17 * i));
    for (const d of ['5,3,3:1000', '5,3,3:0001', '3,4,3:0110', '7,2,5:1001']) {
      const s = slice(wythoff(parseDiagram(d)), 0.05, view({ rot: m }));
      // Euler for the section: every edge is shared by two polygons.
      const at = (i: number) => [0, 1, 2].map((k) => s.segments.data[i * 4 + k].toFixed(4)).join();
      const degree = new Map<string, number>();
      for (let i = 0; i < s.segments.length / 4; i++) degree.set(at(i), (degree.get(at(i)) ?? 0) + 1);
      expect(Math.min(...degree.values())).toBeGreaterThanOrEqual(3);
      expect(measure(s).volume).toBeGreaterThan(0.5);
    }
  });
  it('is empty outside the object', () => expect(slice(cube, 1.2).triangles.length).toBe(0));
});

describe('formulas', () => {
  const at = (s: string, re: number, im = 0) => compile(s, ['z'])({ z: [re, im] });
  it.each([
    ['z^2', 1, 2, -3, 4],
    ['2z + 1', 3, 0, 7, 0],
    ['-z^2', 2, 0, -4, 0],
    ['1/(z^2+1)', 0, 0, 1, 0],
    ['exp(i*pi)', 0, 0, -1, 0],
    ['2^3^2', 0, 0, 512, 0],
    ['sqrt(z)', -4, 0, 0, 2],
    ['conj(z)*z', 3, 4, 25, 0],
  ])('%s', (s, re, im, x, y) => {
    const r = at(s, re, im);
    expect(r[0]).toBeCloseTo(x, 9);
    expect(r[1]).toBeCloseTo(y, 9);
  });
  it.each(['', 'z +', 'sin z', '(z', 'z)', 'foo(z)', 'alert(1)', 'z $ 2'])('rejects “%s” with a reason', (s) => {
    expect(() => at(s, 1)).toThrow(ExpressionError);
  });
});

describe('models', () => {
  it('reads OBJ, including negative and slashed indices', () => {
    const m = parseModel('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1/1/1 2/2/2 -1//3\n');
    expect(m.faces).toEqual([[0, 1, 2]]);
  });
  it('reads OFF and 4OFF', () => {
    expect(parseModel('OFF\n3 1 3\n0 0 0\n1 0 0\n0 1 0\n3 0 1 2').faces).toEqual([[0, 1, 2]]);
    expect(parseModel('4OFF\n3 1 0\n0 0 0 1\n1 0 0 1\n0 1 0 1\n3 0 1 2').verts[2]).toEqual([0, 1, 0, 1]);
  });
  it('explains files it cannot use', () => {
    expect(() => parseModel('hello')).toThrow(/No faces/);
    expect(() => parseModel('v 0 0 0\nf 1 2 3')).toThrow(/not in the file/);
  });
  it('has a closed letter R', () => {
    const seen = new Map<string, number>();
    letterR().faces.forEach((f) =>
      f.forEach((a, i) => {
        const b = f[(i + 1) % f.length];
        const k = a < b ? `${a},${b}` : `${b},${a}`;
        seen.set(k, (seen.get(k) ?? 0) + 1);
      }),
    );
    expect([...seen.values()].every((n) => n === 2)).toBe(true);
  });
  it('fits lifted models in the unit ball', () => {
    for (const how of ['flat', 'prism', 'cone'] as const) {
      const p = lift(letterR(), how, 1.4).surface.position;
      for (let i = 0; i < p.length; i += 4) expect(Math.hypot(p[i], p[i + 1], p[i + 2], p[i + 3])).toBeLessThanOrEqual(1 + 1e-6);
    }
  });
});

describe('catalogue', () => {
  it('builds every object, sized to fit the stage', () => {
    for (const item of CATALOG.flatMap((g) => g.items)) {
      const s = item.build(defaultParams(item));
      const p = s.polytope ? s.polytope.verts.flat() : (s.surface?.position ?? s.segments?.ends);
      if (!p) {
        if (!s.solid) expect(FIELD_INSIDE[s.field!.key]).toBeTypeOf('function');
        continue;
      }
      let far = 0;
      const keep = s.surface?.tint;
      for (let i = 0; i < p.length; i += 4) {
        if (keep && keep[(i / 4) * 3 + 2] < 0) continue;
        far = Math.max(far, Math.hypot(p[i], p[i + 1], p[i + 2], p[i + 3]));
      }
      expect(Number.isFinite(far), item.id).toBe(true);
      expect(far, item.id).toBeGreaterThan(0.9);
      expect(far, item.id).toBeLessThan(item.id === 'flow' ? 4 : 1.001);
    }
  });
  it('has unique ids', () => expect(ITEMS.size).toBe(CATALOG.flatMap((g) => g.items).length));
});
