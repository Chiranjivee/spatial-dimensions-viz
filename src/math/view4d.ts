import type { Mat4, Vec4 } from './mat4d';

export type Projection = 'perspective' | 'parallel' | 'stereographic';

/** Everything between an object's own coordinates and the 3D picture. */
export interface View4 {
  rot: Mat4;
  projection: Projection;
  /** Distance of the 4D eye along +w, in object radii. */
  eye: number;
  /** 0 = untouched, 1 = fully inverted in a 3-sphere. */
  invert: number;
  /**
   * Where along w the inversion is centred, between −1 and 1. Its radius and a
   * final shift are chosen so that the unit 3-sphere always lands on itself.
   */
  invertCentre: number;
}

/** Scale of the w = 0 sphere in stereographic view. Mirrors STEREO in shaders.ts. */
export const STEREO_SCALE = 0.43;

/** Rotate, then invert. The shader function `toView4` does the same on the GPU. */
export function toView4(v: View4, x: number, y: number, z: number, w: number): Vec4 {
  const m = v.rot;
  let a = m[0] * x + m[1] * y + m[2] * z + m[3] * w;
  let b = m[4] * x + m[5] * y + m[6] * z + m[7] * w;
  let c = m[8] * x + m[9] * y + m[10] * z + m[11] * w;
  let d = m[12] * x + m[13] * y + m[14] * z + m[15] * w;
  if (v.invert > 0) {
    const t = v.invert;
    const e = d - v.invertCentre;
    const k = (1 - v.invertCentre ** 2) / Math.max(a * a + b * b + c * c + e * e, 1e-4);
    const s = 1 - t + t * k;
    a *= s;
    b *= s;
    c *= s;
    d = (1 - t) * d + t * (e * k - v.invertCentre);
  }
  return [a, b, c, d];
}

/** Drop from 4D to 3D. Returns the point and the local magnification. */
export function project(v: View4, p: Vec4): [number, number, number, number] {
  let [x, y, z, w] = p;
  let k = 1;
  if (v.projection === 'perspective') {
    k = v.eye / Math.max(v.eye - w, 0.04 * v.eye);
  } else if (v.projection === 'stereographic') {
    const n = 1 / Math.max(Math.hypot(x, y, z, w), 1e-5);
    x *= n;
    y *= n;
    z *= n;
    w *= n;
    k = STEREO_SCALE / Math.max(1 - w, 1e-3);
  }
  return [x * k, y * k, z * k, k];
}
