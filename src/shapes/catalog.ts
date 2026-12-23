import type { Projection } from '../math/view4d';
import { diagramName, dual as dualOf, parseDiagram, wythoff } from './coxeter';
import { everyday, KidneyStone, THIN, type Everyday } from './everyday';
import { letterR, lift, parseModel, type Lift } from './import';
import { e8, flake, grandAntiprism, snub24, STARS, starPolytope } from './special';
import {
  calabiYau, cliffordTorus, complexGraph, flow, FLOWS, hopf, kleinBottle, lawson, parametric, projectivePlane,
  rootSurface, seashell, spunTrefoil, torusKnots, trefoil, type Built,
} from './surfaces';
import type { Count, Params, ParamSpec, Polytope, Shape } from './types';

/** View settings an object looks best with. Anything left out goes back to its default. */
export interface Look {
  projection?: Projection;
  view?: 'shadow' | 'slice' | 'both';
  eye?: number;
  slice?: number;
  faces?: boolean;
  edges?: boolean;
  corners?: boolean;
  opacity?: number;
  thickness?: number;
  colour?: 'w' | 'part' | 'fibre';
  shrink?: number;
  /** Starting turns: plane id and degrees. */
  turn?: Partial<Record<'xy' | 'xz' | 'yz' | 'xw' | 'yw' | 'zw', number>>;
  spin?: Partial<Record<'xy' | 'xz' | 'yz' | 'xw' | 'yw' | 'zw', number>>;
}

export interface Item {
  id: string;
  name: string;
  /** One or two plain sentences for the wall label. */
  about: string;
  params?: ParamSpec[];
  look?: Look;
  build(p: Params): Shape;
  /** Keep a change of settings within what is possible, saying why when something is in the way. */
  limit?(from: Params, to: Params): { params: Params; blocked?: string };
  /** A short sequence the viewer can play, with a line on the stage about where things stand. */
  story?: { button(p: Params): string; stops(p: Params): Params[]; status(p: Params, view: string): string };
}
export interface Group {
  name: string;
  items: Item[];
}

const n = (x: number) => x.toLocaleString('en-US');
const num = (p: Params, k: string) => Number(p[k]);

function polytopeCounts(p: Polytope): Count[] {
  const out: Count[] = [
    { label: 'corners', value: n(p.verts.length) },
    { label: 'edges', value: n(p.edges.length) },
  ];
  if (p.faces.length) out.push({ label: 'faces', value: n(p.faces.length) });
  if (p.cells.length) out.push({ label: 'cells', value: n(p.cells.length) });
  return out;
}

function fromPolytope(name: string, p: Polytope): Shape {
  const e = p.edges.length;
  return { name, polytope: p, counts: polytopeCounts(p), fineness: Math.min(1, Math.max(0.22, Math.sqrt(900 / e))) };
}

/** The dual of a finite polytope shape, or null where the idea does not apply. */
export function dualShape(s: Shape): Shape | null {
  if (!s.polytope?.cells.length || s.name.startsWith('Flake')) return null;
  return fromPolytope(`Dual of the ${s.name[0].toLowerCase()}${s.name.slice(1)}`, dualOf(s.polytope));
}

function fromSurface(name: string, b: Built, counts: Count[], fineness = 0.45): Shape {
  return { name, surface: b.surface, segments: b.segments, counts, fineness };
}
/** Everyday things keep a margin round them, so perspective has room to enlarge what is near in w. */
function fromSolid(name: string, solid: Everyday, coversCentre: boolean, margin = 1.2): Shape {
  return {
    name, solid, counts: [{ label: 'dimensions', value: '4' }],
    field: { key: 'everyday', uniforms: [], bound: solid.reach * margin, step: 0.9, coversCentre },
  };
}
const patch = (b: Built): Count => ({ label: 'triangles', value: n(b.surface.index.length / 3) });

const diagram = (id: string, value: string, about: string, look?: Look): Item => ({
  id,
  name: diagramName(parseDiagram(value)),
  about,
  look,
  params: [{ key: 'diagram', label: 'Mirrors', type: 'diagram', value }],
  build(p) {
    const d = parseDiagram(String(p.diagram));
    return fromPolytope(diagramName(d), wythoff(d));
  },
});

const JULIAS: Record<string, Params> = {
  coral: { c1: -0.125, c2: -0.256, c3: 0.847, c4: 0.0895 },
  whirl: { c1: -0.2, c2: 0.8, c3: 0, c4: 0 },
  dendrite: { c1: -0.291, c2: -0.399, c3: 0.339, c4: 0.437 },
  ribs: { c1: -0.213, c2: -0.041, c3: -0.563, c4: -0.56 },
  shells: { c1: -1, c2: 0.2, c3: 0, c4: 0 },
};
const FLAKES: Record<string, { label: string; diagram: string; ratio: number; max: number }> = {
  '5': { label: '5-cell', diagram: '3,3,3:1000', ratio: 1 / 2, max: 5 },
  '16': { label: '16-cell', diagram: '4,3,3:0001', ratio: 1 / 2, max: 3 },
  '8': { label: 'Tesseract', diagram: '4,3,3:1000', ratio: 1 / 3, max: 3 },
  '24': { label: '24-cell', diagram: '3,4,3:1000', ratio: 1 / 3, max: 2 },
};

export const CATALOG: Group[] = [
  {
    name: 'Polytopes',
    items: [
      diagram('c120', '5,3,3:1000', 'A closed shell of 120 dodecahedra, three round every edge. The 4D cousin of the dodecahedron.', {
        projection: 'stereographic', opacity: 0.16, spin: { xw: 1 }, turn: { yw: 18 },
      }),
      diagram('c600', '5,3,3:0001', '600 tetrahedra, twenty meeting at every corner. The 4D cousin of the icosahedron.', {
        eye: 1.9, opacity: 0.1, spin: { zw: 1 },
      }),
      diagram('c24', '3,4,3:1000', '24 octahedra. It has no counterpart in three dimensions, or in five or more.', {
        eye: 1.8, opacity: 0.3, spin: { xw: 1 },
      }),
      diagram('omni', '5,3,3:1111', 'The largest uniform shape in four dimensions: every mirror of the 120-cell family is ringed.', {
        projection: 'stereographic', faces: false, spin: { xw: 1 },
      }),
      diagram('runc', '5,3,3:1001', 'The cells of a 120-cell pulled apart, with prisms filling the gaps.', {
        projection: 'stereographic', opacity: 0.4, colour: 'part', shrink: 0.3, edges: false, spin: { xw: 1 },
      }),
      diagram('bi24', '3,4,3:0110', '48 truncated cubes, all alike. The meeting point between a 24-cell and its dual.', {
        view: 'both', eye: 2.2, opacity: 0.08, spin: { xw: 1 },
      }),
      diagram('tess', '4,3,3:1000', 'The familiar 4D cube, here as a yardstick for the others.', { eye: 1.9, opacity: 0.25, spin: { xw: 1 } }),
      {
        id: 'duo',
        name: 'Duoprism',
        about: 'Two polygons multiplied together, each living in its own plane. With many sides it closes on a duocylinder.',
        params: [
          { key: 'p', label: 'First polygon', type: 'range', min: 3, max: 32, step: 1, value: 12 },
          { key: 'q', label: 'Second polygon', type: 'range', min: 3, max: 32, step: 1, value: 7 },
        ],
        look: { projection: 'stereographic', opacity: 0.35, colour: 'part', spin: { xw: 1 }, turn: { zw: 30 } },
        build: (p) => fromPolytope(`${p.p}-${p.q} duoprism`, wythoff(parseDiagram(`${p.p},2,${p.q}:1001`))),
      },
      {
        id: 'star',
        name: 'Star polytopes',
        about: 'One of ten regular shapes whose faces or cells pass through each other. Slice it to see the points.',
        params: [{ key: 'symbol', label: 'Which star', type: 'select', options: STARS, value: '5/2,3,3' }],
        look: { view: 'slice', slice: 0.12, eye: 2.4, opacity: 0.1, spin: { xw: 1 } },
        build: (p) => fromPolytope(STARS.find((s) => s.value === p.symbol)?.label ?? 'Star', starPolytope(String(p.symbol))),
      },
      {
        id: 'snub24',
        name: 'Snub 24-cell',
        about: 'A 600-cell with 24 corners sliced off, leaving 24 icosahedra among 120 tetrahedra.',
        look: { eye: 1.7, opacity: 0.4, colour: 'part', shrink: 0.35, thickness: 0.5, spin: { yw: 1 } },
        build: () => fromPolytope('Snub 24-cell', snub24()),
      },
      {
        id: 'gap',
        name: 'Grand antiprism',
        about: 'Two interlocked rings of ten antiprisms, with 300 tetrahedra between. No arrangement of mirrors produces it.',
        look: { projection: 'stereographic', opacity: 0.2, colour: 'part', spin: { zw: 1 } },
        build: () => fromPolytope('Grand antiprism', grandAntiprism()),
      },
      {
        id: 'e8',
        name: 'E₈ root figure',
        about: 'An eight-dimensional lattice folded into four: two 600-cells in the golden ratio, joined by their 8D edges.',
        look: { eye: 3, corners: true, spin: { xw: 1, yz: 1 } },
        build() {
          const g = e8();
          return fromPolytope('E₈ root figure', { ...g, faces: [], cells: [], faceKind: [], cellKind: [] });
        },
      },
    ],
  },
  {
    name: 'Everyday things in 4D',
    items: [
      {
        id: 'apple',
        name: 'Apple',
        about: 'An apple that is round in four directions, not three. Tip it over in yw and the stem leaves our space, until only a red ball is left.',
        params: [{ key: 'bite', label: 'Bite', type: 'range', min: 0, max: 1, step: 0.01, value: 0.62, hint: 'Bite deep enough to reach the seeds' }],
        look: { view: 'slice', colour: 'part', eye: 2.6, opacity: 0.2, spin: { yw: 1 } },
        build: (p) => fromSolid('Apple', everyday.apple(num(p, 'bite')), true),
      },
      {
        id: 'doughnut',
        name: 'Doughnut',
        about: 'Iced on top, with sprinkles you can only reach by turning it through w. Tipped over in yw, its hole closes into a hollow.',
        look: { view: 'slice', colour: 'part', eye: 2.6, opacity: 0.2, spin: { yw: 1 } },
        build: () => fromSolid('Doughnut', everyday.doughnut(), false),
      },
      {
        id: 'mug',
        name: 'Mug of coffee',
        about: 'Turn it in xw: the handle leaves our space while the cup stays put. In 4D a loop is a poor handle, as a finger can slip off it sideways.',
        params: [{ key: 'fill', label: 'Coffee', type: 'range', min: 0.02, max: 1, step: 0.01, value: 0.9 }],
        look: { view: 'slice', colour: 'part', eye: 2.6, opacity: 0.2, spin: { xw: 1 }, turn: { yz: 24 } },
        build: (p) => fromSolid('Mug of coffee', everyday.mug(num(p, 'fill')), true),
      },
      {
        id: 'duck',
        name: 'Rubber duck',
        about: 'Move it along w and the eyes and beak go first, then the head, then the body. Our space only ever holds one slice of it.',
        look: { view: 'slice', colour: 'part', eye: 2.6, opacity: 0.2, spin: { xw: 1 } },
        build: () => fromSolid('Rubber duck', everyday.duck(), true),
      },
      {
        id: 'stone',
        name: 'Kidney stone',
        about: 'An ordinary 3D kidney, with no thickness along w. Lift the stone a little way along w, carry it across and set it down outside.',
        params: [
          { key: 'lift', label: 'Lift along w', type: 'range', min: 0, max: 0.8, step: 0.01, value: 0 },
          { key: 'across', label: 'Carry across', type: 'range', min: 0, max: 1, step: 0.01, value: 0, hint: 'Try this first without lifting' },
        ],
        look: { view: 'both', colour: 'part', eye: 2.6, opacity: 0.17, spin: {} },
        build(p) {
          const s = fromSolid('Kidney stone', everyday.kidney(num(p, 'lift'), num(p, 'across')), true, 1.02);
          return { ...s, flat: true, counts: [{ label: 'dimensions', value: '3' }] };
        },
        limit(from, to) {
          const at = (p: Params) => ({ lift: num(p, 'lift'), across: num(p, 'across') });
          const r = KidneyStone.move(at(from), at(to));
          if (!r.blocked) return { params: to };
          return {
            params: { ...to, lift: r.lift, across: r.across },
            blocked: num(to, 'lift') < num(from, 'lift') ? 'There is something solid here in our space. Carry the stone further before setting it down.' : 'Blocked: the stone is against a wall. Lift it along w and the wall is no longer in the way.',
          };
        },
        story: {
          button: (p) => (num(p, 'across') < 0.5 ? 'Take the stone out' : 'Put it back'),
          stops(p) {
            const end = num(p, 'across') < 0.5 ? 1 : 0;
            const legs: Params[] = [{ lift: 0.5 }, { across: end }, { lift: 0 }];
            return legs;
          },
          status(p, view) {
            const away = num(p, 'lift') > THIN;
            if (away) return view === 'slice' ? 'The stone has left our space, so there is nothing of it to see.' : 'The stone is out of our space. No wall can touch it.';
            return num(p, 'across') < 0.5 ? 'The stone is in our space, inside the kidney.' : 'The stone is back in our space, outside the kidney. Nothing was cut.';
          },
        },
      },
    ],
  },
  {
    name: 'Surfaces',
    items: [
      {
        id: 'calabi',
        name: 'Calabi–Yau section',
        about: 'Solutions of z₁ⁿ + z₂ⁿ = 1 in two complex numbers. String theory curls its extra dimensions into spaces like this.',
        params: [{ key: 'n', label: 'Power n', type: 'range', min: 2, max: 9, step: 1, value: 5 }],
        look: { projection: 'parallel', opacity: 0.85, colour: 'part', spin: { zw: 1 }, turn: { zw: 45, xz: 20 } },
        build(p) {
          const b = calabiYau(num(p, 'n'));
          return fromSurface('Calabi–Yau section', b, [{ label: 'patches', value: n(num(p, 'n') ** 2) }, patch(b)], 0.4);
        },
      },
      {
        id: 'klein',
        name: 'Klein bottle',
        about: 'One-sided and closed. In 3D it has to cut through itself; in 4D it never does.',
        look: { projection: 'perspective', eye: 2.5, opacity: 0.55, spin: { xw: 1 } },
        build() {
          const b = kleinBottle();
          return fromSurface('Klein bottle', b, [patch(b)]);
        },
      },
      {
        id: 'lawson',
        name: 'Lawson surface',
        about: 'A soap-film surface inside the 3-sphere. Change the two winding numbers to get tori and Klein bottles.',
        params: [
          { key: 'm', label: 'First winding', type: 'range', min: 1, max: 6, step: 1, value: 3 },
          { key: 'k', label: 'Second winding', type: 'range', min: 1, max: 6, step: 1, value: 2 },
        ],
        look: { projection: 'stereographic', opacity: 0.6, colour: 'part', spin: { xw: 1 }, turn: { xw: 30, yw: 25 } },
        build(p) {
          const b = lawson(num(p, 'm'), num(p, 'k'));
          return fromSurface(`Lawson surface ${p.m}, ${p.k}`, b, [patch(b)]);
        },
      },
      {
        id: 'clifford',
        name: 'Clifford torus',
        about: 'A perfectly flat torus: no stretching anywhere. Turn it in xw and its inside becomes its outside.',
        look: { projection: 'stereographic', opacity: 0.6, spin: { xw: 1 } },
        build() {
          const b = cliffordTorus();
          return fromSurface('Clifford torus', b, [patch(b)]);
        },
      },
      {
        id: 'rp2',
        name: 'Projective plane',
        about: 'A sphere with every point glued to the one opposite. From some directions it looks like Steiner’s Roman surface, from others like a cross-cap.',
        look: { projection: 'parallel', opacity: 0.6, spin: { zw: 1 } },
        build() {
          const b = projectivePlane();
          return fromSurface('Projective plane', b, [patch(b)]);
        },
      },
      {
        id: 'root',
        name: 'Riemann surface',
        about: 'All branches of w = z^(p/q) at once. The sheets that seem to cross in 3D are separate in 4D.',
        params: [
          { key: 'p', label: 'p', type: 'range', min: 1, max: 7, step: 1, value: 1 },
          { key: 'q', label: 'q', type: 'range', min: 1, max: 7, step: 1, value: 3 },
        ],
        look: { projection: 'parallel', opacity: 0.8, colour: 'part', spin: { zw: 1 }, turn: { yz: -60 } },
        build(p) {
          const b = rootSurface(num(p, 'p'), num(p, 'q'));
          return fromSurface(`w = z^(${p.p}/${p.q})`, b, [{ label: 'sheets', value: n(num(p, 'q')) }, patch(b)]);
        },
      },
      {
        id: 'spun',
        name: 'Knotted torus',
        about: 'A trefoil spun about a plane. Curves cannot be knotted in 4D, but surfaces can, and this one is.',
        look: { projection: 'perspective', eye: 1.9, opacity: 0.4, colour: 'part', spin: { yw: 1 }, turn: { yz: 70, xw: 35, zw: 30 } },
        build() {
          const b = spunTrefoil();
          return fromSurface('Knotted torus', b, [patch(b)]);
        },
      },
    ],
  },
  {
    name: 'Curves and flows',
    items: [
      {
        id: 'hopf',
        name: 'Hopf fibration',
        about: 'The 3-sphere combed into circles. No two touch, and every pair is linked like a chain.',
        params: [
          { key: 'rings', label: 'Nested tori', type: 'range', min: 1, max: 9, step: 1, value: 5 },
          { key: 'per', label: 'Circles in each', type: 'range', min: 3, max: 48, step: 1, value: 22 },
        ],
        look: { projection: 'stereographic', colour: 'part', spin: { xw: 1 } },
        build(p) {
          const s = hopf(num(p, 'rings'), num(p, 'per'));
          return { name: 'Hopf fibration', segments: s, counts: [{ label: 'circles', value: n(num(p, 'rings') * num(p, 'per')) }], fineness: 0.55 };
        },
      },
      {
        id: 'knots',
        name: 'Torus knots',
        about: 'Curves winding p times one way and q the other over a flat torus. Turning through w slides them past each other.',
        params: [
          { key: 'p', label: 'p', type: 'range', min: 1, max: 9, step: 1, value: 3 },
          { key: 'q', label: 'q', type: 'range', min: 1, max: 9, step: 1, value: 7 },
          { key: 'strands', label: 'Strands', type: 'range', min: 1, max: 6, step: 1, value: 2 },
        ],
        look: { projection: 'stereographic', colour: 'part', thickness: 1.6, spin: { xw: 1 } },
        build(p) {
          const s = torusKnots(num(p, 'p'), num(p, 'q'), num(p, 'strands'));
          return { name: `${p.p}, ${p.q} torus knot`, segments: s, counts: [{ label: 'segments', value: n(s.tint.length) }], fineness: 1 };
        },
      },
      {
        id: 'flow',
        name: 'Hyperchaos',
        about: 'The path of a point pushed about by a 4D equation. It needs all four dimensions to be this unpredictable.',
        params: [
          { key: 'system', label: 'System', type: 'select', value: 'rossler', options: Object.entries(FLOWS).map(([value, f]) => ({ value, label: f.label })) },
          { key: 'length', label: 'Path length', type: 'range', min: 2000, max: 40000, step: 1000, value: 16000 },
        ],
        look: { projection: 'perspective', eye: 2.6, spin: { xw: 1 } },
        build(p) {
          const s = flow(String(p.system), num(p, 'length'));
          return { name: FLOWS[String(p.system)]?.label ?? 'Flow', segments: s, counts: [{ label: 'steps', value: n(s.tint.length) }], fineness: 0.45 };
        },
      },
    ],
  },
  {
    name: 'Fractals and solids',
    items: [
      {
        id: 'julia',
        name: 'Quaternion Julia set',
        about: 'Every 4D number that stays put under q → q² + c. You see one 3D slice; turn it through w to walk through the rest.',
        params: [
          {
            key: 'preset', label: 'Start from', type: 'select', value: 'coral',
            options: [
              { value: 'coral', label: 'Coral' }, { value: 'whirl', label: 'Whirl' }, { value: 'dendrite', label: 'Dendrite' },
              { value: 'ribs', label: 'Ribs' }, { value: 'shells', label: 'Shells' },
            ],
          },
          ...(['c1', 'c2', 'c3', 'c4'] as const).map((key, i): ParamSpec => ({
            key, label: ['c, real', 'c, i', 'c, j', 'c, k'][i], type: 'range', min: -1.2, max: 1.2, step: 0.005, value: JULIAS.coral[key] as number,
          })),
        ],
        look: { view: 'slice', colour: 'part', spin: { yw: 1 } },
        build: (p) => ({
          name: 'Quaternion Julia set',
          counts: [{ label: 'dimensions', value: '4' }],
          field: { key: 'julia', uniforms: [num(p, 'c1'), num(p, 'c2'), num(p, 'c3'), num(p, 'c4')], bound: 1.5, step: 0.9, coversCentre: true },
        }),
      },
      {
        id: 'juliabrot',
        name: 'Juliabrot',
        about: 'One 4D object holding every quadratic Julia set and the Mandelbrot set, as slices in different directions.',
        look: { view: 'slice', colour: 'part', spin: { yw: 1 }, turn: { yz: -70 } },
        build: () => ({
          name: 'Juliabrot',
          counts: [{ label: 'dimensions', value: '4' }],
          field: { key: 'juliabrot', uniforms: [], bound: 2.05, step: 0.75, coversCentre: true },
        }),
      },
      {
        id: 'sponge',
        name: 'Hypersponge',
        about: 'Menger’s sponge carried up a dimension. Slices straight across look familiar; tilted ones bloom into stars.',
        params: [
          { key: 'levels', label: 'Levels', type: 'range', min: 1, max: 5, step: 1, value: 4 },
          { key: 'holes', label: 'Holes', type: 'select', value: '0', options: [{ value: '0', label: 'Wide' }, { value: '1', label: 'Narrow' }] },
        ],
        look: { view: 'slice', colour: 'w', turn: { xw: 45, yw: 35.26, zw: 30 }, spin: { zw: 1 } },
        build: (p) => ({
          name: 'Hypersponge',
          counts: [{ label: 'blocks', value: n((num(p, 'holes') ? 72 : 48) ** num(p, 'levels')) }],
          field: { key: 'sponge', uniforms: [num(p, 'levels'), num(p, 'holes')], bound: 2, step: 0.95 },
        }),
      },
      {
        id: 'flake',
        name: 'Polytope flake',
        about: 'A shape built from shrunken copies of itself, one at each corner, repeated. Sierpiński’s triangle, two dimensions up.',
        params: [
          { key: 'base', label: 'Built from', type: 'select', value: '5', options: Object.entries(FLAKES).map(([value, f]) => ({ value, label: f.label })) },
          { key: 'depth', label: 'Repeats', type: 'range', min: 1, max: 5, step: 1, value: 4, hint: 'Large bases stop at 2 or 3' },
        ],
        look: { projection: 'perspective', eye: 1.7, opacity: 0.35, spin: { xw: 1 }, turn: { xw: 35, yw: 25, zw: 40 } },
        build(p) {
          const f = FLAKES[String(p.base)] ?? FLAKES['5'];
          const depth = Math.min(f.max, num(p, 'depth'));
          const base = wythoff(parseDiagram(f.diagram));
          const { centres, size, owner } = flake(base, f.ratio, depth);
          const m = base.verts.length;
          const mf = base.faces.length;
          const out: Polytope = { verts: [], edges: [], faces: [], cells: [], edgeKind: [], faceKind: [], cellKind: [] };
          centres.forEach((c, i) => {
            for (const v of base.verts) out.verts.push(v.map((x, k) => c[k] + x * size));
            for (const [a, b] of base.edges) out.edges.push([a + i * m, b + i * m]), out.edgeKind.push(owner[i] % 5);
            for (const l of base.faces) out.faces.push(l.map((v) => v + i * m)), out.faceKind.push(owner[i] % 5);
            for (const l of base.cells) out.cells.push(l.map((v) => v + i * mf)), out.cellKind.push(owner[i] % 5);
          });
          const s = fromPolytope(`Flake of the ${f.label.toLowerCase()}`, out);
          return { ...s, counts: [{ label: 'copies', value: n(centres.length) }, ...s.counts.slice(1, 2)] };
        },
      },
      {
        id: 'tiger',
        name: 'Tiger',
        about: 'A thickened Clifford torus: a solid with two independent holes. Its slice turns from two rings into one as you turn it.',
        params: [
          { key: 'a', label: 'First radius', type: 'range', min: 0.2, max: 1, step: 0.01, value: 0.68 },
          { key: 'b', label: 'Second radius', type: 'range', min: 0.2, max: 1, step: 0.01, value: 0.68 },
          { key: 'r', label: 'Thickness', type: 'range', min: 0.05, max: 0.5, step: 0.01, value: 0.27 },
        ],
        look: { view: 'slice', spin: { xw: 1 }, turn: { zw: 20 } },
        build: (p) => ({
          name: 'Tiger',
          counts: [{ label: 'dimensions', value: '4' }],
          field: { key: 'tiger', uniforms: [num(p, 'a'), num(p, 'b'), num(p, 'r')], bound: Math.hypot(num(p, 'a') + num(p, 'r'), num(p, 'b') + num(p, 'r')) + 0.02, step: 1 },
        }),
      },
      {
        id: 'ditorus',
        name: 'Ditorus',
        about: 'A torus of tori. Depending on the angle, its slice is a pair of rings side by side, stacked, or one inside the other.',
        params: [
          { key: 'a', label: 'Large radius', type: 'range', min: 0.3, max: 1.1, step: 0.01, value: 0.8 },
          { key: 'b', label: 'Middle radius', type: 'range', min: 0.1, max: 0.6, step: 0.01, value: 0.37 },
          { key: 'r', label: 'Thickness', type: 'range', min: 0.03, max: 0.3, step: 0.01, value: 0.14 },
        ],
        look: { view: 'slice', spin: { xw: 1 }, turn: { yz: 60, xw: 40 } },
        build: (p) => ({
          name: 'Ditorus',
          counts: [{ label: 'dimensions', value: '4' }],
          field: { key: 'ditorus', uniforms: [num(p, 'a'), num(p, 'b'), num(p, 'r')], bound: num(p, 'a') + num(p, 'b') + num(p, 'r') + 0.02, step: 1 },
        }),
      },
      {
        id: 'gyroid',
        name: '4D gyroid ball',
        about: 'An endless labyrinth wall in four dimensions, trimmed to a ball. No two slices have quite the same tunnels.',
        params: [
          { key: 'f', label: 'Tunnels', type: 'range', min: 3, max: 16, step: 0.1, value: 8 },
          { key: 't', label: 'Wall', type: 'range', min: 0.05, max: 0.9, step: 0.01, value: 0.28 },
        ],
        look: { view: 'slice', spin: { zw: 1 } },
        build: (p) => ({
          name: '4D gyroid ball',
          counts: [{ label: 'dimensions', value: '4' }],
          field: { key: 'gyroid', uniforms: [num(p, 'f'), num(p, 't')], bound: 1.02, step: 0.8, coversCentre: true },
        }),
      },
    ],
  },
  {
    name: 'Handed 3D objects',
    items: [
      {
        id: 'trefoil',
        name: 'Trefoil knot',
        about: 'An ordinary 3D knot with a handedness. Turn it over through w and it comes back as its mirror image.',
        look: { projection: 'parallel', opacity: 1, colour: 'part', spin: {} },
        build() {
          const b = trefoil();
          return { ...fromSurface('Trefoil knot', b, [patch(b)]), flat: true };
        },
      },
      {
        id: 'shell',
        name: 'Seashell',
        about: 'A shell that coils one way only. No turn in 3D reverses it. One turn through w does.',
        look: { projection: 'parallel', opacity: 1, spin: {}, colour: 'part', turn: { yz: 65 } },
        build() {
          const b = seashell();
          return { ...fromSurface('Seashell', b, [patch(b)], 0.3), flat: true };
        },
      },
    ],
  },
  {
    name: 'Make your own',
    items: [
      {
        id: 'graph',
        name: 'Complex function',
        about: 'The whole graph of f(z): two numbers in, two out, so it takes four dimensions to draw. Colour is the angle of f(z).',
        params: [
          { key: 'f', label: 'f(z) =', type: 'formula', value: '1/(z^2+1)', examples: ['z^3', 'sin(3z)/2', 'z^3 - 1/z', 'exp(3z)/3', 'sqrt(z^2-1)'] },
          { key: 'r', label: 'Radius of z', type: 'range', min: 0.3, max: 4, step: 0.05, value: 2 },
          { key: 'h', label: 'Cut off above', type: 'range', min: 0.5, max: 10, step: 0.1, value: 2.5 },
        ],
        look: { projection: 'parallel', opacity: 0.8, colour: 'part', spin: { zw: 1 }, turn: { yz: -60 } },
        build(p) {
          const b = complexGraph(String(p.f), num(p, 'r'), num(p, 'h'));
          return fromSurface(`f(z) = ${p.f}`, b, [patch(b)], 0.35);
        },
      },
      {
        id: 'param',
        name: 'Surface from formulas',
        about: 'Write x, y, z and w in terms of u and v.',
        params: [
          { key: 'x', label: 'x =', type: 'formula', value: 'cos(u)*(2 + cos(3v))' },
          { key: 'y', label: 'y =', type: 'formula', value: 'sin(u)*(2 + cos(3v))' },
          { key: 'z', label: 'z =', type: 'formula', value: 'cos(v)*(2 + sin(2u))' },
          { key: 'w', label: 'w =', type: 'formula', value: 'sin(v)*(2 + sin(2u))' },
          { key: 'su', label: 'u runs to (× π)', type: 'range', min: 0.5, max: 8, step: 0.5, value: 2 },
          { key: 'sv', label: 'v runs to (× π)', type: 'range', min: 0.5, max: 8, step: 0.5, value: 2 },
        ],
        look: { projection: 'perspective', eye: 2.2, opacity: 0.6, colour: 'part', spin: { xw: 1 } },
        build(p) {
          const b = parametric(String(p.x), String(p.y), String(p.z), String(p.w), num(p, 'su'), num(p, 'sv'));
          return fromSurface('Your surface', b, [patch(b)]);
        },
      },
      {
        id: 'model',
        name: 'Your 3D model',
        about: 'Load an OBJ or OFF file and carry it into 4D. Until you do, this letter R stands in.',
        params: [
          { key: 'file', label: 'Model file', type: 'file', value: '', accept: '.obj,.off,.4off' },
          {
            key: 'lift', label: 'Carry into 4D as', type: 'select', value: 'prism',
            options: [{ value: 'prism', label: 'Prism: swept along w' }, { value: 'cone', label: 'Pyramid: drawn to a point' }, { value: 'flat', label: 'Flat: left in 3D' }],
          },
          { key: 'height', label: 'Length along w', type: 'range', min: 0.1, max: 2, step: 0.05, value: 0.8 },
        ],
        look: { projection: 'perspective', eye: 2.2, opacity: 0.4, spin: { xw: 1 } },
        build(p) {
          const loaded = models.get(String(p.file));
          const m = lift(loaded ?? letterR(), p.lift as Lift, num(p, 'height'));
          return {
            name: loaded ? String(p.file) : 'Letter R',
            flat: p.lift === 'flat',
            surface: m.surface,
            segments: m.segments,
            counts: [{ label: 'faces before lifting', value: n(m.faces) }],
            fineness: Math.min(1, Math.max(0.2, Math.sqrt(600 / Math.max(1, m.segments.tint.length)))),
          };
        },
      },
    ],
  },
];

/** Values that choosing an option writes into the other controls. */
export const OPTION_SETS: Record<string, Record<string, Params>> = { 'julia.preset': JULIAS };

const models = new Map<string, ReturnType<typeof parseModel>>();
export function addModel(name: string, text: string) {
  models.set(name, parseModel(text));
}

export const ITEMS = new Map(CATALOG.flatMap((g) => g.items).map((i) => [i.id, i]));
export const defaultParams = (item: Item): Params => Object.fromEntries((item.params ?? []).map((p) => [p.key, p.value]));
