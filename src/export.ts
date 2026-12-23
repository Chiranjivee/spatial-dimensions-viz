import { project, toView4 } from './math/view4d';
import { fieldScale, type Scene4 } from './render/engine';
import type { Slicer } from './render/slicer';
import { surfaceNet } from './shapes/everyday';
import type { Shape } from './shapes/types';

/** Whatever is on the stage as a Wavefront OBJ: faces as polygons, edges as lines. */
export function toObj(shape: Shape, s: Scene4, slice: Slicer | null): string {
  const out = [`# ${shape.name}, ${s.view === 'slice' ? `slice at w = ${s.slice.toFixed(3)}` : `${s.projection} projection`} from 4D`, `o ${shape.name.replace(/\s+/g, '_')}`];
  const v = (x: number, y: number, z: number) => out.push(`v ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`);
  if (s.view === 'slice' && shape.solid) {
    // Mesh the slice itself: turn each point of our space back into the object's own coordinates.
    const { solid } = shape;
    const k = fieldScale(shape);
    const m = s.rot;
    let first = 1;
    for (const skin of solid.skins) {
      const net = surfaceNet((x, y, z) => {
        const q = [x, y, z, s.slice];
        const p = [0, 1, 2, 3].map((c) => (m[c] * q[0] + m[4 + c] * q[1] + m[8 + c] * q[2] + m[12 + c] * q[3]) / k);
        return skin(p as [number, number, number, number]) * k;
      }, 1.2, 110);
      for (let i = 0; i < net.points.length; i += 3) v(net.points[i], net.points[i + 1], net.points[i + 2]);
      for (let i = 0; i < net.index.length; i += 3) out.push(`f ${net.index[i] + first} ${net.index[i + 1] + first} ${net.index[i + 2] + first}`);
      first += net.points.length / 3;
    }
    return out.join('\n') + '\n';
  }
  if (s.view === 'slice' && slice) {
    const t = slice.triangles;
    for (let i = 0; i < t.length; i += 4) v(t.data[i], t.data[i + 1], t.data[i + 2]);
    for (let i = 1; i <= t.length / 4; i += 3) out.push(`f ${i} ${i + 1} ${i + 2}`);
    if (!t.length) {
      const e = slice.segments;
      for (let i = 0; i < e.length; i += 4) v(e.data[i], e.data[i + 1], e.data[i + 2]);
      for (let i = 1; i <= e.length / 4; i += 2) out.push(`l ${i} ${i + 1}`);
    }
    return out.join('\n') + '\n';
  }
  const cast = (x: number, y: number, z: number, w: number) => {
    const p = project(s, toView4(s, x, y, z, w));
    v(p[0], p[1], p[2]);
  };
  if (shape.polytope) {
    for (const p of shape.polytope.verts) cast(p[0], p[1], p[2], p[3]);
    if (s.faces) for (const f of shape.polytope.faces) out.push(`f ${f.map((i) => i + 1).join(' ')}`);
    if (s.edges) for (const [a, b] of shape.polytope.edges) out.push(`l ${a + 1} ${b + 1}`);
  } else if ((shape.surface && s.faces) || shape.solid) {
    const { position: p, index, tint, sheets } = shape.surface ?? shape.solid!.shells(fieldScale(shape));
    for (const { firstVertex, vertices, moves } of sheets ?? []) {
      const by = shape.solid!.shift;
      if (moves && by) for (let i = 0; i < vertices * 4; i++) p[firstVertex * 4 + i] += by[i % 4] * fieldScale(shape);
    }
    for (let i = 0; i < p.length; i += 4) cast(p[i], p[i + 1], p[i + 2], p[i + 3]);
    for (let i = 0; i < index.length; i += 3) {
      const t = [index[i], index[i + 1], index[i + 2]];
      if (t.every((k) => tint[k * 3 + 2] >= 0)) out.push(`f ${t.map((k) => k + 1).join(' ')}`);
    }
  } else if (shape.segments) {
    const e = shape.segments.ends;
    for (let i = 0; i < e.length; i += 4) cast(e[i], e[i + 1], e[i + 2], e[i + 3]);
    for (let i = 1; i <= e.length / 4; i += 2) out.push(`l ${i} ${i + 1}`);
  }
  return out.join('\n') + '\n';
}

export function download(name: string, data: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export const fileName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'object';
