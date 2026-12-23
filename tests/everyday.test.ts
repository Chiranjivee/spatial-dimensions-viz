import { describe, expect, it } from 'vitest';
import { everyday, surfaceNet } from '../src/shapes/everyday';
import { dice, scatter } from './solid';

describe('what the captions promise', () => {
  const r = dice(3);
  const spots = Array.from({ length: 4000 }, () => scatter(r, 1.1));

  it('tipping the apple over in yw leaves a plain ball and no stem', () => {
    const whole = everyday.apple(0);
    const wrong = spots.filter(([x, y, z]) => whole.distance([x, 0, z, y]) < 0 !== Math.hypot(x, y, z) < 0.94);
    expect(wrong).toEqual([]);
  });
  it('turning the mug in xw takes the handle away and leaves the cup', () => {
    const mug = everyday.mug(0.8);
    expect(mug.distance([0.94, 0.02, 0, 0])).toBeLessThan(0); // handle, to begin with
    expect(mug.distance([0, 0.02, 0, 0.94])).toBeGreaterThan(0.1); // a quarter turn later
    // Compare the cup and coffee before and after, clear of the handle.
    const near = spots.filter(([x, , z]) => Math.hypot(x, z) < 0.55 || x < 0);
    expect(near.length).toBeGreaterThan(1500);
    expect(near.filter(([x, y, z]) => mug.distance([0, y, z, x]) < 0 !== mug.distance([x, y, z, 0]) < 0)).toEqual([]);
  });
  it('tipping the doughnut over in yw closes its hole into a hollow', () => {
    const d = everyday.doughnut();
    expect(d.distance([0, 0, 0, 0])).toBeGreaterThan(0); // empty in the middle
    for (const way of spots.slice(0, 300)) {
      const l = Math.hypot(way[0], way[1], way[2]);
      const [x, y, z] = way.map((c) => (c / l) * 0.62);
      expect(d.distance([x, 0, z, y])).toBeLessThan(0); // but walled in on every side
    }
  });
  it('the duck loses its eyes, then its beak, then its head, then its body', () => {
    const duck = everyday.duck();
    const gone = (x: number, y: number, z: number) => {
      let w = 0;
      while (duck.distance([x, y, z, w]) < 0) w += 0.002;
      return w;
    };
    const [beak, head, body] = [gone(0.82, 0.3, 0), gone(0.34, 0.36, 0), gone(-0.08, -0.32, 0)];
    expect(duck.colour([0.62, 0.49, 0.24, 0])).toBe('#141414');
    expect(duck.colour([0.62, 0.49, 0.24, 0.1])).not.toBe('#141414');
    expect(beak).toBeLessThan(head);
    expect(head).toBeLessThan(body);
  });
  it('a bite opens to the outside, however deep', () => {
    const way = [0.72, 0.1, 0.68].map((x) => x / Math.hypot(0.72, 0.1, 0.68));
    const along = (a: ReturnType<typeof everyday.apple>, s: number) => a.distance([way[0] * s, way[1] * s, way[2] * s, 0]);
    let last = Infinity;
    for (const bite of [0.4, 0.6, 0.8, 1]) {
      const a = everyday.apple(bite);
      let s = 1.4;
      while (s > 0 && along(a, s) > 0) s -= 0.005;
      expect(s, `bite ${bite}`).toBeLessThan(last - 0.05); // clear all the way in, and deeper each time
      last = s;
    }
    expect(last).toBeLessThan(0.2);
    expect(along(everyday.apple(0), 0.9)).toBeLessThan(0); // no bite, whole apple
  });
  it('a deep bite shows flesh, core and seeds', () => {
    const a = everyday.apple(1);
    const seen = new Set<string>();
    const net = surfaceNet((x, y, z) => a.distance([x, y, z, 0]), 1.1, 90);
    for (let i = 0; i < net.points.length; i += 3) seen.add(a.colour([net.points[i], net.points[i + 1], net.points[i + 2], 0]));
    for (const c of ['#c4161c', '#f6e7b4', '#dccf86', '#3b1d0e', '#5d3b1e', '#3f8f2b']) expect(seen, c).toContain(c);
  });
});

it('meshes a ball closed and in the right place', () => {
  const { points, index } = surfaceNet((x, y, z) => Math.hypot(x, y, z) - 0.7, 1, 40);
  const edges = new Map<string, number>();
  for (let i = 0; i < index.length; i += 3)
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const [p, q] = [index[i + a], index[i + b]].sort((x, y) => x - y);
      edges.set(`${p},${q}`, (edges.get(`${p},${q}`) ?? 0) + 1);
    }
  expect([...edges.values()].every((n) => n === 2)).toBe(true);
  for (let i = 0; i < points.length; i += 3) expect(Math.hypot(points[i], points[i + 1], points[i + 2])).toBeCloseTo(0.7, 1);
});
