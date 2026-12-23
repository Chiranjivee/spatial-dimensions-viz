import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import { download, fileName, toObj } from './export';
import { apply, orthonormalize, PLANES, rotateDirections, rotatePlane, scaleAxis, type Mat4, type Vec4 } from './math/mat4d';
import { Engine, type Scene4 } from './render/engine';
import { defaultParams, dualShape, ITEMS } from './shapes/catalog';
import type { Shape } from './shapes/types';
import { fromLink, initialState, lookOf, startRotation, Store, toLink, type AppState } from './state';
import { button, choice, h, slider } from './ui/dom';
import { library } from './ui/library';
import { panel } from './ui/panel';
import { wheel } from './ui/wheel';

const linked = location.hash.length > 1 ? fromLink(location.hash, initialState()) : null;
const store = new Store(linked?.state ?? initialState());
let rot: Mat4 = linked?.rot ?? startRotation(ITEMS.get(store.state.item)!);
let shape: Shape | null = null;
let dirty = true;

// ─── Stage ────────────────────────────────────────────────────────────────

const canvas = h('canvas', { class: 'view', tabindex: 0, 'aria-label': '3D view. Drag to look around; hold Shift and drag to turn the object through w' });
const engine = new Engine(canvas);

const title = h('h1');
const about = h('p', { class: 'about' });
const counts = h('dl');
const status = h('p', { class: 'status', 'aria-live': 'polite' });
const storyButton = button('', tellStory);
const story = h('div', { class: 'story' }, status, storyButton);
const label = h('header', { class: 'label' }, title, counts, about, story);

const cam = { yaw: linked?.cam?.[0] ?? 0.55, pitch: linked?.cam?.[1] ?? 0.28, dist: linked?.cam?.[2] ?? 5 };
const camDrift = { yaw: 0, pitch: 0 };
function placeCamera() {
  const c = Math.cos(cam.pitch);
  // Portrait stages are narrower than they are tall, so step back to fit.
  const d = cam.dist * Math.max(1, 0.92 / Math.max(0.3, engine.camera.aspect));
  engine.camera.position.set(Math.sin(cam.yaw) * c * d, Math.sin(cam.pitch) * d, Math.cos(cam.yaw) * c * d);
  engine.camera.lookAt(0, 0, 0);
  engine.camera.updateMatrixWorld();
  dirty = true;
}

/** Turn the object between a screen direction and w. */
function pushThroughW(dx: number, dy: number) {
  const e = engine.camera.matrixWorld.elements;
  const right: Vec4 = [e[0], e[1], e[2], 0];
  const up: Vec4 = [e[4], e[5], e[6], 0];
  const w: Vec4 = [0, 0, 0, 1];
  rotateDirections(rot, w, right, dx);
  rotateDirections(rot, w, up, -dy);
  dirty = true;
}

const touches = new Map<number, { x: number; y: number }>();
let pinch = 0;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  canvas.focus({ preventScroll: true });
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  camDrift.yaw = camDrift.pitch = 0;
  pinch = 0;
});
canvas.addEventListener('pointermove', (e) => {
  const was = touches.get(e.pointerId);
  if (!was) return;
  const dx = e.clientX - was.x;
  const dy = e.clientY - was.y;
  was.x = e.clientX;
  was.y = e.clientY;
  if (touches.size === 2) {
    // Two fingers: pinch to come closer, slide to turn through w.
    const [a, b] = [...touches.values()];
    const gap = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) zoom(pinch / gap);
    pinch = gap;
    pushThroughW(dx * 0.003, dy * 0.003);
    return;
  }
  const through = (store.state.drag === '4d') !== (e.shiftKey || e.buttons === 2);
  if (through) pushThroughW(dx * 0.006, dy * 0.006);
  else {
    camDrift.yaw = -dx * 0.007;
    camDrift.pitch = dy * 0.007;
    orbit(camDrift.yaw, camDrift.pitch);
  }
});
const lift = (e: PointerEvent) => {
  touches.delete(e.pointerId);
  pinch = 0;
};
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('wheel', (e) => (e.preventDefault(), zoom(Math.exp(e.deltaY * 0.0011))), { passive: false });
function orbit(yaw: number, pitch: number) {
  cam.yaw += yaw;
  cam.pitch = Math.max(-1.5, Math.min(1.5, cam.pitch + pitch));
  placeCamera();
}
function zoom(f: number) {
  cam.dist = Math.max(1, Math.min(16, cam.dist * f));
  placeCamera();
}

// ─── The w axis: colour key and slice handle in one ───────────────────────

const REACH = 1.05;
const sliceInput = h('input', { type: 'range', id: 'slice', min: -REACH, max: REACH, step: 0.002, 'aria-label': 'Slice position along w', orient: 'vertical' });
sliceInput.addEventListener('input', () => store.set({ slice: Number(sliceInput.value), sweep: false }));
const sliceOut = h('output', { for: 'slice' });
const sweepButton = button('Sweep', () => store.set({ sweep: !store.state.sweep }), { class: 'sweep', title: 'Carry the slice back and forth along w' });
const axis = h('div', { class: 'axis' }, h('span', { class: 'end', title: 'Towards +w' }, 'ana'), h('div', { class: 'ramp' }, sliceInput), h('span', { class: 'end', title: 'Towards −w' }, 'kata'), sliceOut, sweepButton);

// ─── Turning deck ─────────────────────────────────────────────────────────

const rolled = PLANES.map(() => 0);
const coast = PLANES.map(() => 0);
const turn = (i: number, a: number) => {
  rotatePlane(rot, PLANES[i].a, PLANES[i].b, a);
  rolled[i] += a;
  dirty = true;
};
const wheels = PLANES.map((p, i) =>
  wheel({
    id: p.id,
    label: p.id,
    title: `Turn in the ${p.id} plane`,
    w: p.b === 3,
    turn: (a) => turn(i, a),
    coast: (v) => (coast[i] = Math.max(-6, Math.min(6, v))),
    spin: () => {
      const now = store.state.spin[p.id];
      store.set({ spin: { ...store.state.spin, [p.id]: now === 0 ? 1 : now === 1 ? -1 : 0 }, playing: true });
    },
  }),
);
const drag = choice({
  label: 'Dragging the stage', value: store.state.drag, input: (v) => store.set({ drag: v }),
  options: [{ value: '3d', label: 'Look around', title: 'Shift-drag turns through w' }, { value: '4d', label: 'Turn through w', title: 'Shift-drag looks around' }],
});
const play = button('Pause', () => store.set({ playing: !store.state.playing }), { class: 'play', title: 'Space' });
const speed = slider({ label: 'Speed', min: 0.1, max: 4, step: 0.05, value: store.state.speed, show: (v) => `${v.toFixed(1)}×`, input: (v) => store.set({ speed: v }) });
const reset = button('Reset', resetView, { title: 'Back to this object’s starting position (R)' });
const deck = h(
  'div', { class: 'deck' },
  h('div', { class: 'wheels' },
    h('div', { class: 'bank', role: 'group', 'aria-label': 'Turn within 3D' }, h('span', { class: 'bank-name' }, 'Turn within 3D'), ...wheels.slice(0, 3).map((w) => w.el)),
    h('div', { class: 'bank', role: 'group', 'aria-label': 'Turn through w' }, h('span', { class: 'bank-name' }, 'Turn through w'), ...wheels.slice(3).map((w) => w.el))),
  h('div', { class: 'transport' }, drag.el, speed.el, play, reset),
);

// ─── Inversions, each played out over a moment ────────────────────────────

interface Tween { t: number; length: number; step: (now: number, before: number) => void; end?: () => void; story?: boolean }
let tweens: Tween[] = [];
const ease = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const mirror = [1, 1, 1, 1];

function reflect(axis: number) {
  if (mirror[axis] !== 1) return;
  tweens.push({
    t: 0, length: 0.9,
    step: (now) => (mirror[axis] = 1 - 2 * now),
    end: () => (scaleAxis(rot, axis, -1), (mirror[axis] = 1)),
  });
}
const halfTurn = (planes: number[]) =>
  tweens.push({ t: 0, length: 1.8, step: (now, before) => planes.forEach((i) => turn(i, (now - before) * Math.PI)) });

/** Play an object's story, one stop after another, from wherever things are now. */
function tellStory() {
  const item = ITEMS.get(store.state.item)!;
  if (!item.story || tweens.some((w) => w.story)) return;
  blocked = '';
  const legs = item.story.stops(store.state.params);
  const leg = () => {
    const to = legs.shift();
    if (!to) return;
    const from = store.state.params;
    const far = Math.max(...Object.keys(to).map((k) => Math.abs(Number(to[k]) - Number(from[k]))));
    tweens.push({
      t: 0, length: 0.5 + 1.5 * far, story: true, end: leg,
      step: (now) => store.set({ params: { ...store.state.params, ...Object.fromEntries(Object.keys(to).map((k) => [k, Number(from[k]) + (Number(to[k]) - Number(from[k])) * now])) } }),
    });
  };
  leg();
}
/** Why the last change by hand stopped short, until the next one. */
let blocked = '';

function resetView() {
  const item = ITEMS.get(store.state.item)!;
  rot = startRotation(item);
  tweens = [];
  mirror.fill(1);
  coast.fill(0);
  rolled.fill(0);
  Object.assign(cam, { yaw: 0.55, pitch: 0.28, dist: 5 });
  placeCamera();
  blocked = '';
  store.set({ slice: item.look?.slice ?? 0, invert: 0, shrink: 0, ...(item.story && { params: defaultParams(item) }) });
}

// ─── Page ─────────────────────────────────────────────────────────────────

const lib = library((id) => {
  const item = ITEMS.get(id)!;
  rot = startRotation(item);
  tweens = [];
  mirror.fill(1);
  coast.fill(0);
  blocked = '';
  store.set(lookOf(item));
  openDrawer(null);
});
const controls = panel(store, {
  mirror: reflect,
  turnOver: () => halfTurn([3]),
  throughCentre: () => halfTurn([0, 5]),
  image() {
    // Always save at double resolution, whatever the screen is running at.
    engine.setSize(width, height, 2, 1);
    engine.render(scene(), true);
    shown = -1;
    dirty = true;
    canvas.toBlob((b) => b && download(`${fileName(shape!.name)}.png`, b));
  },
  edited(why = '') {
    tweens = tweens.filter((w) => !w.story);
    blocked = why;
  },
  model() {
    if (shape!.field && !shape!.solid) return say('This solid is marched on the graphics card and has no mesh to save. Save an image instead');
    download(`${fileName(shape!.name)}.obj`, new Blob([toObj(shape!, scene(), engine.lastSlice)], { type: 'text/plain' }));
  },
  async link() {
    const url = toLink(store.state, rot, [cam.yaw, cam.pitch, cam.dist]);
    history.replaceState(null, '', url);
    try {
      await navigator.clipboard.writeText(url);
      say('Link copied');
    } catch {
      say('The link is in the address bar, ready to copy');
    }
  },
});
const toast = h('p', { class: 'toast', role: 'status' });
let toastTimer = 0;
function say(t: string) {
  toast.textContent = t;
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('on'), 3200);
}

const libBox = h('aside', { class: 'library', id: 'library' }, h('p', { class: 'brand' }, 'Ana Kata', h('span', {}, '4D object viewer')), lib.el);
const panelBox = h('aside', { class: 'panel', id: 'controls', 'aria-label': 'Controls' }, controls.el);
const drawerButtons = (['library', 'controls'] as const).map((id) =>
  button(id === 'library' ? 'Objects' : 'Controls', () => openDrawer(document.body.dataset.drawer === id ? null : id), { 'aria-controls': id }),
);
function openDrawer(id: 'library' | 'controls' | null) {
  if (id) document.body.dataset.drawer = id;
  else delete document.body.dataset.drawer;
  drawerButtons.forEach((b) => b.setAttribute('aria-expanded', String(b.getAttribute('aria-controls') === id)));
}
openDrawer(null);
const stage = h('main', { class: 'stage' }, h('div', { class: 'floor' }, canvas, label, axis, toast), deck);
document.getElementById('app')!.append(libBox, stage, panelBox, h('div', { class: 'tabs' }, ...drawerButtons));

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') openDrawer(null);
  const el = e.target as HTMLElement;
  if (e.ctrlKey || e.metaKey || e.altKey || el.closest('input, select, button, textarea')) return;
  if (e.key === ' ') store.set({ playing: !store.state.playing });
  else if (e.key === 'r') resetView();
  else if ('xyzw'.includes(e.key)) reflect('xyzw'.indexOf(e.key));
  else if (e.key === 'o') halfTurn([3]);
  else return;
  e.preventDefault();
});

// ─── State to screen ──────────────────────────────────────────────────────

function build(s: AppState) {
  const item = ITEMS.get(s.item)!;
  try {
    let next = item.build(s.params);
    if (s.dual) next = dualShape(next) ?? next;
    shape = next;
    engine.setShape(next);
    controls.fail('');
  } catch (e) {
    controls.fail((e as Error).message);
    return;
  }
  title.textContent = shape.name;
  about.textContent = s.dual ? 'Every cell has become a corner and every corner a cell.' : item.about;
  counts.replaceChildren(...shape.counts.map((c) => h('div', {}, h('dd', {}, c.value), h('dt', {}, c.label))));
}

function sync(s: AppState) {
  document.documentElement.dataset.theme = s.theme;
  lib.sync(s.item);
  controls.sync(s, shape);
  drag.sync(s.drag);
  speed.sync(s.speed);
  const slicing = s.view !== 'shadow' || (!!shape?.field && !shape.solid);
  axis.classList.toggle('slicing', slicing);
  axis.classList.toggle('coloured', s.colour === 'w');
  axis.hidden = !slicing && s.colour !== 'w';
  sweepButton.setAttribute('aria-pressed', String(s.sweep));
  PLANES.forEach((p, i) => wheels[i].setSpin(s.spin[p.id]));
  const spinning = Object.values(s.spin).some(Boolean) || s.sweep;
  play.textContent = s.playing ? 'Pause' : 'Play';
  play.toggleAttribute('disabled', !spinning);
  syncSlice(s.slice);
  const tale = ITEMS.get(s.item)!.story;
  story.hidden = !tale;
  if (tale) {
    const line = blocked || tale.status(s.params, s.view);
    if (status.textContent !== line) status.textContent = line;
    storyButton.textContent = tale.button(s.params);
  }
  dirty = true;
}
function syncSlice(v: number) {
  sliceInput.value = String(v);
  sliceOut.textContent = `w = ${(Math.abs(v) < 0.0005 ? 0 : v).toFixed(2).replace('-', '−')}`;
}

store.subscribe((s, changed) => {
  if (changed.has('item') || changed.has('params') || changed.has('dual')) build(s);
  if (changed.has('theme')) {
    localStorage.setItem('anakata.theme', s.theme);
    document.documentElement.dataset.theme = s.theme;
    lib.repaint();
  }
  sync(s);
});

/** The rotation with any half-finished mirror flip folded in. */
function scene(): Scene4 {
  const m = new Float64Array(rot);
  mirror.forEach((f, i) => f !== 1 && scaleAxis(m, i, Math.abs(f) < 1e-3 ? 1e-3 : f));
  return { ...store.state, rot: m };
}

// ─── Frame loop ───────────────────────────────────────────────────────────

const STEPS = [0.35, 0.5, 0.7, 1];
let level = STEPS.length - 1;
let shown = -1;
let slow = 0;
let fast = 0;
let patience = 90;
let lastTime = 0;
let lastMove = 0;
let width = 0;
let height = 0;

function resize() {
  const r = canvas.parentElement!.getBoundingClientRect();
  if (r.width === width && r.height === height) return;
  width = r.width;
  height = r.height;
  shown = -1;
  dirty = true;
}
new ResizeObserver(resize).observe(canvas.parentElement!);

function frame(time: number) {
  requestAnimationFrame(frame);
  const real = time - lastTime;
  const dt = Math.min(0.05, real / 1000);
  lastTime = time;
  const s = store.state;

  if (s.playing) {
    PLANES.forEach((p, i) => {
      // Slightly different rates, so combined spins never quite repeat.
      const v = s.spin[p.id] * s.speed * (0.3 + 0.021 * i);
      if (v) turn(i, v * dt);
    });
    if (s.sweep) {
      const v = 0.92 * Math.sin((sweepPhase += dt * s.speed * 0.55));
      s.slice = v;
      syncSlice(v);
      dirty = true;
    }
  }
  coast.forEach((v, i) => {
    if (Math.abs(v) < 0.02) return void (coast[i] = 0);
    turn(i, v * dt);
    coast[i] = v * Math.exp(-1.5 * dt);
  });
  if (!touches.size && Math.abs(camDrift.yaw) + Math.abs(camDrift.pitch) > 2e-4) {
    orbit(camDrift.yaw, camDrift.pitch);
    camDrift.yaw *= Math.exp(-6 * dt);
    camDrift.pitch *= Math.exp(-6 * dt);
  }
  for (const w of tweens) {
    const before = ease(w.t);
    w.t = Math.min(1, w.t + dt / w.length);
    w.step(ease(w.t), before);
    if (w.t === 1) w.end?.();
    dirty = true;
  }
  tweens = tweens.filter((w) => w.t < 1);

  if (dirty) {
    lastMove = time;
    // Drop resolution when frames run long, and win it back carefully.
    if (real > 30) (slow++, (fast = 0));
    else if (real < 19) (fast++, (slow = Math.max(0, slow - 1)));
    if (slow > 8 && level > 0 && shown >= 0) {
      // Long gaps may just be a throttled tab, so time a frame before giving up detail.
      if (engine.measure(scene()) > 20) (level--, (patience = Math.min(1200, patience * 2)));
      slow = 0;
    }
    if (fast > patience && level < STEPS.length - 1) (level++, (fast = 0));
  }
  // Once things settle, draw one last frame at full resolution.
  // Marched solids get no edge smoothing from the hardware, so theirs is drawn oversize and shrunk.
  const still = !dirty;
  const settled = shape?.field ? STEPS.length : STEPS.length - 1;
  const want = dirty ? level : time - lastMove > 160 ? settled : shown;
  if (width && height && (dirty || want !== shown)) {
    if (want !== shown) {
      const dpr = Math.min(2, devicePixelRatio);
      engine.setSize(width, height, dpr, want === STEPS.length ? 2 / dpr : STEPS[Math.max(0, want)]);
      shown = want;
      placeCamera();
    }
    dirty = false;
    orthonormalize(rot);
    engine.render(scene(), still);
    wheels.forEach((w, i) => w.roll(rolled[i]));
    controls.hand(handedness());
  }
}
let sweepPhase = 0;

// A handle for poking at the app from the browser console while developing.
if (import.meta.env.DEV) Object.assign(window, { viewer: { store, engine, level: () => level, shape: () => shape, rot: () => rot } });

/** For an object that lives flat in w = 0, is what we see the original or its reflection? */
function handedness(): string {
  if (!shape?.flat) return '';
  const [a, b, c] = [apply(rot, 1, 0, 0, 0), apply(rot, 0, 1, 0, 0), apply(rot, 0, 0, 1, 0)];
  const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - b[0] * (a[1] * c[2] - a[2] * c[1]) + c[0] * (a[1] * b[2] - a[2] * b[1]);
  return Math.abs(det) < 0.04 ? 'Edge-on to our space' : det > 0 ? 'You see the original' : 'You see its mirror image';
}

build(store.state);
sync(store.state);
lib.reveal(store.state.item);
resize();
placeCamera();
requestAnimationFrame(frame);
