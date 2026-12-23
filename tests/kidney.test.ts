import { describe, expect, it } from 'vitest';
import { defaultParams, ITEMS } from '../src/shapes/catalog';
import { everyday, KidneyStone, stoneAt, THIN } from '../src/shapes/everyday';
import type { Params } from '../src/shapes/types';
import { dice, scatter, type V4 } from './solid';

const item = ITEMS.get('stone')!;
const start = defaultParams(item);
const go = (from: Params, to: Params) => item.limit!(from, { ...from, ...to });
const kidney = everyday.kidney(0, 0);
const wall = (p: V4) => kidney.toFilm(0, p);
const hollow = (p: V4) => kidney.toFilm(1, p);
const R = 0.1;

describe('getting the stone out', () => {
  it('starts in the hollow, inside the kidney, and ends in the dish, outside', () => {
    const [a, b] = [KidneyStone.gaps(0), KidneyStone.gaps(1)];
    expect(a.pelvis).toBeLessThan(-R); // room for the whole stone
    expect(a.kidney).toBeLessThan(-R);
    expect(b.kidney).toBeGreaterThan(R);
    expect(b.fixed).toBeGreaterThan(0.9 * R); // resting on the dish, not sunk into it
    expect(b.fixed).toBeLessThan(1.1 * R);
    expect(KidneyStone.fits(0, 0)).toBe(true);
    expect(KidneyStone.fits(0, 1)).toBe(true);
  });
  it('cannot be done inside our space: the wall stops it', () => {
    const r = go(start, { across: 1 });
    expect(r.blocked).toMatch(/wall/);
    expect(Number(r.params.across)).toBeLessThan(0.25);
    expect(KidneyStone.gaps(Number(r.params.across)).pelvis).toBeLessThan(0); // still in the hollow
  });
  it('works once lifted along w, and the stone never touches anything on the way', () => {
    let p = go(start, { lift: 0.5 });
    expect(p.blocked).toBeUndefined();
    for (let i = 1; i <= 50; i++) {
      p = go(p.params, { across: i / 50 });
      expect(p.blocked).toBeUndefined();
    }
    p = go(p.params, { lift: 0 });
    expect(p.blocked).toBeUndefined();
    expect(p.params).toMatchObject({ lift: 0, across: 1 });
    // True 4D gap between the lifted stone's middle and both skins, all along the path.
    let gap = Infinity;
    let crossed = 0;
    for (let i = 0; i <= 200; i++) {
      const away = KidneyStone.gaps(i / 200).kidney;
      gap = Math.min(gap, Math.hypot(Math.max(0, away - R), 0.5 - 2 * THIN));
      if (Math.abs(away) < R / 2) crossed++;
    }
    expect(gap).toBeGreaterThan(0.35);
    expect(crossed).toBeGreaterThan(5); // seen from our space, the path really does go through the wall
  });
  it('cannot be set down in the wall', () => {
    const up = go(go(start, { lift: 0.5 }).params, { across: 0.45 }).params;
    const r = go(up, { lift: 0 });
    expect(r.blocked).toMatch(/solid/);
    expect(Number(r.params.lift)).toBeGreaterThan(THIN);
  });
  it('leaves the kidney exactly as it was', () => {
    const after = everyday.kidney(0, 1);
    const r = dice(5);
    for (let i = 0; i < 2000; i++) {
      const p = scatter(r, 1.1);
      p[3] = 0;
      if (after.toFilm(0, p) !== kidney.toFilm(0, p) || after.toFilm(1, p) !== kidney.toFilm(1, p)) throw new Error('the kidney changed');
    }
  });
  it('disappears from our space while lifted, and only then', () => {
    const near = (k: number, lift: number) => everyday.kidney(lift, k).distance([...stoneAt(k), 0]);
    expect(near(0, 0)).toBeLessThan(0);
    expect(near(0, 0.5)).toBeGreaterThan(0);
    expect(near(1, 0)).toBeLessThan(0);
  });
  it('says the right thing at each stage', () => {
    const say = (lift: number, across: number, view = 'both') => item.story!.status({ lift, across }, view);
    expect(say(0, 0)).toMatch(/inside/);
    expect(say(0.5, 0.5)).toMatch(/out of our space/);
    expect(say(0.5, 0.5, 'slice')).toMatch(/nothing of it to see/);
    expect(say(0, 1)).toMatch(/outside.*Nothing was cut/);
    expect(item.story!.button({ lift: 0, across: 1 })).toBe('Put it back');
  });
});

describe('drawing it', () => {
  it('never overstates a distance to a film, so rays cannot jump through one', () => {
    const r = dice(21);
    let jumped = 0;
    let tried = 0;
    for (let i = 0; i < 4000; i++) {
      const p = scatter(r, 1.15);
      p[3] *= 0.03;
      for (const f of [wall, hollow]) {
        const d = f(p);
        for (let t = 0; t < 20; t++) {
          const way = scatter(r, 1);
          const l = Math.hypot(...way) || 1;
          tried++;
          if (f(p.map((x, k) => x + (way[k] / l) * Math.abs(d) * 0.9) as V4) < 0 !== d < 0) jumped++;
        }
      }
    }
    expect(tried).toBe(160000);
    expect(jumped).toBe(0);
  });
  it('has numbers for every part the shader names, and four sheets at the right depths', () => {
    const k = everyday.kidney(0.4, 0.5);
    expect(k.numbers.length).toBe(Number(/uS\[(\d+)\];/.exec(k.glsl)![1]) * 4);
    expect(k.glsl).toBe(kidney.glsl); // so moving the stone never recompiles the shader
    const m = k.shells(1);
    expect(m.sheets!.map((s) => s.moves)).toEqual([false, false, false, true]);
    expect(k.shift).toEqual([...stoneAt(0.5), 0.4]);
    expect(m.sheets!.every((s) => s.count > 500)).toBe(true);
    expect(m.sheets!.reduce((t, s) => t + s.count, 0)).toBe(m.index.length);
  });
  it('fits inside its stated reach, stone and all', () => {
    const p = everyday.kidney(0, 1).shells(1).position;
    let far = 0;
    for (let i = 0; i < p.length; i += 4) far = Math.max(far, Math.hypot(p[i], p[i + 1], p[i + 2]));
    for (let k = 0; k <= 1; k += 0.05) far = Math.max(far, Math.hypot(...stoneAt(k)) + R);
    expect(far).toBeLessThanOrEqual(kidney.reach);
  });
});
