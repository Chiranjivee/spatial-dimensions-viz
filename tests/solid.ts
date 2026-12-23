import { describe, expect, it } from 'vitest';
import type { Everyday } from '../src/shapes/everyday';

export type V4 = [number, number, number, number];
/** Repeatable random numbers. */
export const dice = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const scatter = (r: () => number, size: number): V4 => [0, 0, 0, 0].map(() => (r() * 2 - 1) * size) as V4;

/** What every everyday object must satisfy. Each object has its own test file so they run side by side. */
export const checkSolid = (name: string, solid: Everyday) =>
  describe(name, () => {
  it('never overstates a distance, so rays cannot jump through it', () => {
    // From each empty spot, look round the ball a ray is told it may cross. (Field step: 0.9.)
    const r = dice();
    let jumped = 0;
    let tried = 0;
    for (let i = 0; i < 6000; i++) {
      const p = scatter(r, 1.3);
      const d = solid.distance(p);
      if (d <= 0) continue;
      for (let t = 0; t < 40; t++) {
        const way = scatter(r, 1);
        const l = Math.hypot(...way) || 1;
        tried++;
        if (solid.distance(p.map((x, k) => x + (way[k] / l) * d * 0.9) as V4) < 0) jumped++;
      }
    }
    expect(tried).toBeGreaterThan(150000);
    expect(jumped).toBe(0);
  });
  it('fits inside its stated reach and depth', () => {
    const r = dice(11);
    let far = 0;
    let deep = 0;
    for (let i = 0; i < 40000; i++) {
      const p = scatter(r, 1.4);
      if (solid.distance(p) >= 0) continue;
      far = Math.max(far, Math.hypot(...p));
      deep = Math.max(deep, Math.abs(p[3]));
    }
    expect(far).toBeGreaterThan(0.5);
    expect(far).toBeLessThanOrEqual(solid.reach + 1e-6);
    expect(deep).toBeLessThanOrEqual(solid.depth + 1e-6);
  });
  it('makes sheets that lie on its surface', () => {
    const m = solid.shells(1);
    let worst = 0;
    for (let i = 0; i < m.position.length; i += 4) worst = Math.max(worst, Math.abs(solid.distance([...m.position.subarray(i, i + 4)] as V4)));
    expect(m.index.length).toBeGreaterThan(3000);
    expect(worst).toBeLessThan(0.035);
    expect(m.tangentU.every(Number.isFinite)).toBe(true);
  });
  it('has four vec4 of numbers for every part the shader names', () => {
    const size = Number(/uS\[(\d+)\];/.exec(solid.glsl)![1]);
    expect(solid.numbers.length).toBe(size * 4);
    expect(solid.numbers.every(Number.isFinite)).toBe(true);
  });
});
