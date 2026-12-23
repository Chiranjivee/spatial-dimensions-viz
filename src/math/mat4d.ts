/**
 * 4×4 matrices acting on (x, y, z, w) column vectors, stored row-major.
 * These are rotations and reflections of 4D space, not the homogeneous
 * matrices used for 3D graphics.
 */
export type Mat4 = Float64Array;
export type Vec4 = [number, number, number, number];

export const AXES = ['x', 'y', 'z', 'w'] as const;

/** The six planes a 4D object can turn in. The last three involve w. */
export const PLANES = [
  { id: 'xy', a: 0, b: 1 },
  { id: 'xz', a: 0, b: 2 },
  { id: 'yz', a: 1, b: 2 },
  { id: 'xw', a: 0, b: 3 },
  { id: 'yw', a: 1, b: 3 },
  { id: 'zw', a: 2, b: 3 },
] as const;

export function identity(): Mat4 {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

/** m ← R·m, where R turns axis a towards axis b by `angle` radians. */
export function rotatePlane(m: Mat4, a: number, b: number, angle: number): Mat4 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  for (let k = 0; k < 4; k++) {
    const p = m[a * 4 + k];
    const q = m[b * 4 + k];
    m[a * 4 + k] = c * p - s * q;
    m[b * 4 + k] = s * p + c * q;
  }
  return m;
}

/** m ← R·m, where R turns the unit direction u towards the unit direction v (u ⟂ v). */
export function rotateDirections(m: Mat4, u: Vec4, v: Vec4, angle: number): Mat4 {
  const c = Math.cos(angle) - 1;
  const s = Math.sin(angle);
  for (let k = 0; k < 4; k++) {
    let pu = 0;
    let pv = 0;
    for (let i = 0; i < 4; i++) {
      pu += u[i] * m[i * 4 + k];
      pv += v[i] * m[i * 4 + k];
    }
    for (let i = 0; i < 4; i++) {
      m[i * 4 + k] += u[i] * (c * pu - s * pv) + v[i] * (s * pu + c * pv);
    }
  }
  return m;
}

/** m ← S·m, where S scales one axis. A factor of −1 is a mirror. */
export function scaleAxis(m: Mat4, axis: number, factor: number): Mat4 {
  for (let k = 0; k < 4; k++) m[axis * 4 + k] *= factor;
  return m;
}

export function apply(m: Mat4, x: number, y: number, z: number, w: number): Vec4 {
  return [
    m[0] * x + m[1] * y + m[2] * z + m[3] * w,
    m[4] * x + m[5] * y + m[6] * z + m[7] * w,
    m[8] * x + m[9] * y + m[10] * z + m[11] * w,
    m[12] * x + m[13] * y + m[14] * z + m[15] * w,
  ];
}

/** Gram–Schmidt on the rows, so thousands of small turns do not drift. */
export function orthonormalize(m: Mat4): Mat4 {
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < i; j++) {
      let d = 0;
      for (let k = 0; k < 4; k++) d += m[i * 4 + k] * m[j * 4 + k];
      for (let k = 0; k < 4; k++) m[i * 4 + k] -= d * m[j * 4 + k];
    }
    let n = 0;
    for (let k = 0; k < 4; k++) n += m[i * 4 + k] ** 2;
    n = Math.sqrt(n) || 1;
    for (let k = 0; k < 4; k++) m[i * 4 + k] /= n;
  }
  return m;
}

export function determinant(m: Mat4): number {
  const a = Array.from({ length: 4 }, (_, i) => Array.from(m.subarray(i * 4, i * 4 + 4)));
  let det = 1;
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-12) return 0;
    if (p !== c) {
      [a[p], a[c]] = [a[c], a[p]];
      det = -det;
    }
    det *= a[c][c];
    for (let r = c + 1; r < 4; r++) {
      const f = a[r][c] / a[c][c];
      for (let k = c; k < 4; k++) a[r][k] -= f * a[c][k];
    }
  }
  return det;
}

/** Solve A·x = b for a small dense system. Returns null when A is singular. */
export function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-10) return null;
    [m[p], m[c]] = [m[c], m[p]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}
