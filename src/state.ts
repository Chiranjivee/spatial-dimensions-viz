import { identity, rotatePlane, PLANES, type Mat4 } from './math/mat4d';
import type { Scene4 } from './render/engine';
import { CATALOG, defaultParams, ITEMS, type Item } from './shapes/catalog';
import type { Params } from './shapes/types';

export type PlaneId = (typeof PLANES)[number]['id'];
export type Spin = Record<PlaneId, number>;

export interface AppState extends Omit<Scene4, 'rot'> {
  item: string;
  params: Params;
  dual: boolean;
  /** −1, 0 or 1 for each plane. */
  spin: Spin;
  speed: number;
  playing: boolean;
  sweep: boolean;
  drag: '3d' | '4d';
}

const still = (): Spin => ({ xy: 0, xz: 0, yz: 0, xw: 0, yw: 0, zw: 0 });

const BASE = {
  projection: 'perspective', eye: 2, invert: 0, invertCentre: 0.3, view: 'shadow', slice: 0, edges: true, corners: false, faces: true,
  thickness: 1, opacity: 0.2, shrink: 0, colour: 'w', dual: false, sweep: false,
} as const;

/** Everything an object resets when it is picked. Lights, floor and speed stay as they were. */
export function lookOf(item: Item) {
  const { turn: _turn, spin, ...look } = item.look ?? {};
  return { ...BASE, ...look, spin: { ...still(), ...spin }, item: item.id, params: defaultParams(item) };
}

export function startRotation(item: Item): Mat4 {
  const m = identity();
  for (const p of PLANES) {
    const deg = item.look?.turn?.[p.id];
    if (deg) rotatePlane(m, p.a, p.b, (deg * Math.PI) / 180);
  }
  return m;
}

export function initialState(): AppState {
  const item = CATALOG[0].items[0];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saved = localStorage.getItem('anakata.theme');
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  return {
    ...lookOf(item),
    theme: saved === 'light' || saved === 'dark' ? saved : dark ? 'dark' : 'light',
    floor: true,
    speed: 1,
    playing: !calm,
    drag: '3d',
  };
}

export class Store {
  private listeners: ((s: AppState, changed: Set<string>) => void)[] = [];
  private changed = new Set<string>();
  constructor(public state: AppState) {}

  set(patch: Partial<AppState>) {
    for (const [k, v] of Object.entries(patch)) {
      if ((this.state as unknown as Record<string, unknown>)[k] === v) continue;
      if (!this.changed.size) queueMicrotask(() => this.flush());
      this.changed.add(k);
    }
    this.state = { ...this.state, ...patch };
  }
  subscribe(f: (s: AppState, changed: Set<string>) => void) {
    this.listeners.push(f);
  }
  private flush() {
    const c = this.changed;
    this.changed = new Set();
    for (const f of this.listeners) f(this.state, c);
  }
}

/** Links hold the state as readable JSON after the #. */
export function toLink(s: AppState, rot: Mat4, camera: number[]): string {
  const data = { ...s, rot: [...rot].map((x) => +x.toFixed(4)), cam: camera.map((x) => +x.toFixed(3)) };
  return `${location.origin}${location.pathname}#${encodeURIComponent(JSON.stringify(data))}`;
}

export function fromLink(hash: string, base: AppState): { state: AppState; rot: Mat4; cam?: number[] } | null {
  try {
    const d = JSON.parse(decodeURIComponent(hash.replace(/^#/, '')));
    const item = ITEMS.get(d.item);
    if (!item) return null;
    // Copy only fields we know, and only when the type matches.
    const clean: Record<string, unknown> = { ...base, ...lookOf(item) };
    for (const k of Object.keys(clean)) if (typeof d[k] === typeof clean[k] && k !== 'params' && k !== 'spin') clean[k] = d[k];
    const params = defaultParams(item);
    for (const k of Object.keys(params)) if (typeof d.params?.[k] === typeof params[k]) params[k] = d.params[k];
    const spin = still();
    for (const p of PLANES) spin[p.id] = Math.sign(Number(d.spin?.[p.id]) || 0);
    const rot = Array.isArray(d.rot) && d.rot.length === 16 && d.rot.every(Number.isFinite) ? new Float64Array(d.rot) : startRotation(item);
    const cam = Array.isArray(d.cam) && d.cam.length === 3 && d.cam.every(Number.isFinite) ? d.cam : undefined;
    return { state: { ...(clean as unknown as AppState), params, spin }, rot, cam };
  } catch {
    return null;
  }
}
