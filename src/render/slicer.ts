import { toView4, type View4 } from '../math/view4d';
import { cellPoles, incidence } from '../shapes/coxeter';
import { kindHues } from '../shapes/hues';
import type { Polytope, Shape } from '../shapes/types';

/** Growable typed-array buffer, reused from frame to frame. */
class Buffer32 {
  data = new Float32Array(4096);
  length = 0;
  push(...v: number[]) {
    if (this.length + v.length > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    for (const x of v) this.data[this.length++] = x;
  }
}

/**
 * Cuts a shape with the hyperplane w = c, after rotation. Cells leave polygons,
 * faces leave line segments, and edges leave points.
 */
export class Slicer {
  /** 4 per vertex, three vertices per triangle. */
  readonly triangles = new Buffer32();
  /** Per triangle vertex: how far the cut cell faces along w. */
  readonly lean = new Buffer32();
  readonly triangleHue = new Buffer32();
  /** 8 per segment. */
  readonly segments = new Buffer32();
  readonly segmentHue = new Buffer32();
  /** 4 per point. Only filled when a shape has nothing larger than edges. */
  readonly points = new Buffer32();
  readonly pointHue = new Buffer32();

  private body: Float32Array;
  private moved: Float32Array;
  private faceEdges: number[][] = [];
  private poles: number[][] = [];
  private cellHue: number[] = [];
  private faceHue: number[] = [];
  private crossing = new Float32Array(0);
  private cut = new Uint8Array(0);
  private linkA = new Int32Array(0);
  private linkB = new Int32Array(0);
  private faceSegments: number[][] = [];

  constructor(private shape: Shape) {
    const p = shape.polytope;
    if (p) {
      this.body = new Float32Array(p.verts.flat());
      this.faceEdges = incidence(p).faceEdges;
      this.poles = cellPoles(p).map((n) => {
        const l = Math.hypot(...n) || 1;
        return n.map((x) => x / l);
      });
      const cellHues = kindHues(p.cellKind);
      this.cellHue = p.cellKind.map((k) => cellHues.get(k)!);
      const faceHues = kindHues(p.faceKind);
      this.faceHue = p.faceKind.map((k) => faceHues.get(k)!);
      this.crossing = new Float32Array(p.edges.length * 3);
      this.cut = new Uint8Array(p.edges.length);
      this.linkA = new Int32Array(p.edges.length);
      this.linkB = new Int32Array(p.edges.length);
      this.faceSegments = p.faces.map(() => []);
    } else this.body = shape.surface?.position ?? shape.segments?.ends ?? new Float32Array(0);
    this.moved = new Float32Array(this.body.length);
  }

  compute(view: View4, c: number) {
    for (const b of [this.triangles, this.lean, this.triangleHue, this.segments, this.segmentHue, this.points, this.pointHue]) b.length = 0;
    const { body, moved } = this;
    for (let i = 0; i < body.length; i += 4) {
      const q = toView4(view, body[i], body[i + 1], body[i + 2], body[i + 3]);
      moved[i] = q[0];
      moved[i + 1] = q[1];
      moved[i + 2] = q[2];
      moved[i + 3] = q[3] - c;
    }
    if (this.shape.polytope) this.cutPolytope(this.shape.polytope, view, c);
    else if (this.shape.surface) this.cutSurface(c);
    else this.cutCurves(c);
  }

  private cutPolytope(p: Polytope, view: View4, c: number) {
    const { moved, crossing, cut, linkA, linkB, faceSegments } = this;
    const only = !p.faces.length;
    p.edges.forEach(([a, b], e) => {
      const wa = moved[a * 4 + 3];
      const wb = moved[b * 4 + 3];
      const hit = wa >= 0 !== wb >= 0;
      cut[e] = hit ? 1 : 0;
      if (!hit) return;
      const t = wa / (wa - wb);
      for (let k = 0; k < 3; k++) crossing[e * 3 + k] = moved[a * 4 + k] + t * (moved[b * 4 + k] - moved[a * 4 + k]);
      if (only) {
        this.points.push(crossing[e * 3], crossing[e * 3 + 1], crossing[e * 3 + 2], c);
        this.pointHue.push(p.edgeKind[e] / 5);
      }
    });
    if (only) return;

    // Each face the hyperplane crosses gives one segment, or several if the face is a star.
    this.faceEdges.forEach((edges, f) => {
      const seg = faceSegments[f];
      seg.length = 0;
      for (const e of edges) if (cut[e]) seg.push(e);
      if (seg.length > 2) {
        const [u, v] = farthest(seg, crossing);
        const d = [0, 1, 2].map((k) => crossing[v * 3 + k] - crossing[u * 3 + k]);
        const along = (e: number) => crossing[e * 3] * d[0] + crossing[e * 3 + 1] * d[1] + crossing[e * 3 + 2] * d[2];
        seg.sort((x, y) => along(x) - along(y));
      }
      for (let i = 0; i + 1 < seg.length; i += 2) {
        const [u, v] = [seg[i] * 3, seg[i + 1] * 3];
        this.segments.push(crossing[u], crossing[u + 1], crossing[u + 2], c, crossing[v], crossing[v + 1], crossing[v + 2], c);
        this.segmentHue.push(this.faceHue[f]);
      }
    });

    // Inside one cell the segments join end to end. Walk each loop and fill it.
    const m = view.rot;
    p.cells.forEach((faces, ci) => {
      const touched: number[] = [];
      for (const f of faces) {
        const seg = faceSegments[f];
        for (let i = 0; i + 1 < seg.length; i += 2) {
          for (const [x, y] of [[seg[i], seg[i + 1]], [seg[i + 1], seg[i]]]) {
            if (!touched.includes(x)) {
              touched.push(x);
              linkA[x] = y;
              linkB[x] = -1;
            } else linkB[x] = y;
          }
        }
      }
      if (touched.length < 3) return;
      const n = this.poles[ci];
      const lean = m[12] * n[0] + m[13] * n[1] + m[14] * n[2] + m[15] * n[3];
      const left = new Set(touched);
      while (left.size) {
        const first = left.values().next().value as number;
        const loop: number[] = [];
        let at = first;
        while (left.delete(at)) {
          loop.push(at);
          at = left.has(linkA[at]) ? linkA[at] : linkB[at];
          if (at < 0) break;
        }
        if (loop.length < 3) continue;
        const mid = [0, 0, 0];
        for (const e of loop) for (let k = 0; k < 3; k++) mid[k] += crossing[e * 3 + k] / loop.length;
        loop.forEach((e, i) => {
          const g = loop[(i + 1) % loop.length];
          this.triangles.push(
            mid[0], mid[1], mid[2], c,
            crossing[e * 3], crossing[e * 3 + 1], crossing[e * 3 + 2], c,
            crossing[g * 3], crossing[g * 3 + 1], crossing[g * 3 + 2], c,
          );
          this.lean.push(lean, lean, lean);
          this.triangleHue.push(this.cellHue[ci], this.cellHue[ci], this.cellHue[ci]);
        });
      }
    });
  }

  private cutSurface(c: number) {
    const { index, tint } = this.shape.surface!;
    const m = this.moved;
    for (let i = 0; i < index.length; i += 3) {
      const t = [index[i], index[i + 1], index[i + 2]];
      const up = t.map((v) => m[v * 4 + 3] >= 0);
      if (up[0] === up[1] && up[1] === up[2]) continue;
      if (t.some((v) => tint[v * 3 + 2] < 0)) continue;
      const odd = up[0] === up[1] ? 2 : up[0] === up[2] ? 1 : 0;
      const a = t[odd];
      const ends: number[] = [];
      for (const b of [t[(odd + 1) % 3], t[(odd + 2) % 3]]) {
        const s = m[a * 4 + 3] / (m[a * 4 + 3] - m[b * 4 + 3]);
        for (let k = 0; k < 3; k++) ends.push(m[a * 4 + k] + s * (m[b * 4 + k] - m[a * 4 + k]));
        ends.push(c);
      }
      this.segments.push(...ends);
      this.segmentHue.push((Math.atan2(tint[a * 3 + 1], tint[a * 3]) / (2 * Math.PI) + 1) % 1);
    }
  }

  private cutCurves(c: number) {
    const s = this.shape.segments;
    if (!s) return;
    const m = this.moved;
    for (let i = 0; i < s.tint.length; i++) {
      const a = i * 8;
      const b = a + 4;
      if (m[a + 3] >= 0 === m[b + 3] >= 0) continue;
      const t = m[a + 3] / (m[a + 3] - m[b + 3]);
      this.points.push(m[a] + t * (m[b] - m[a]), m[a + 1] + t * (m[b + 1] - m[a + 1]), m[a + 2] + t * (m[b + 2] - m[a + 2]), c);
      this.pointHue.push(s.tint[i]);
    }
  }
}

function farthest(edges: number[], at: Float32Array): [number, number] {
  let best = -1;
  let pair: [number, number] = [edges[0], edges[1]];
  for (const u of edges)
    for (const v of edges) {
      const d = (at[u * 3] - at[v * 3]) ** 2 + (at[u * 3 + 1] - at[v * 3 + 1]) ** 2 + (at[u * 3 + 2] - at[v * 3 + 2]) ** 2;
      if (d > best) [best, pair] = [d, [u, v]];
    }
  return pair;
}
