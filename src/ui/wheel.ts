import { button, h } from './dom';

export interface Wheel {
  el: HTMLElement;
  /** Roll the drawing to match how far the plane has turned. */
  roll(angle: number): void;
  setSpin(dir: number): void;
}

/**
 * A knurled thumbwheel. Drag it to turn one plane, flick it to coast, or use
 * the button beside it to keep it spinning.
 */
export function wheel(o: { id: string; label: string; title: string; w: boolean; turn: (rad: number) => void; coast: (radPerSec: number) => void; spin: () => void }): Wheel {
  const canvas = h('canvas', {
    class: 'wheel', role: 'slider', tabindex: 0, 'aria-label': o.title, 'aria-valuemin': 0, 'aria-valuemax': 360, 'aria-valuenow': 0, title: `${o.title}. Drag, flick or use the arrow keys`,
  });
  const g = canvas.getContext('2d')!;
  let angle = 0;
  let drawn = NaN;
  const RAD_PER_PX = 0.012;

  function draw() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width) return;
    const dpr = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.round(width * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      drawn = NaN;
    }
    if (drawn === angle) return;
    drawn = angle;
    const css = getComputedStyle(canvas);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const body = g.createLinearGradient(0, 0, width, 0);
    if (o.w) {
      body.addColorStop(0, css.getPropertyValue('--kata'));
      body.addColorStop(1, css.getPropertyValue('--ana'));
    } else {
      body.addColorStop(0, css.getPropertyValue('--wheel'));
      body.addColorStop(1, css.getPropertyValue('--wheel'));
    }
    g.fillStyle = body;
    g.fillRect(0, 0, width, height);
    // Ridges on a cylinder seen side-on: they bunch up towards the ends.
    const R = width / 2;
    const n = 36;
    const roll = angle * 1.0;
    for (let i = 0; i < n; i++) {
      const a = ((((i / n) * 2 * Math.PI + roll) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      if (a > Math.PI) continue;
      const x = R - Math.cos(a) * R;
      const face = Math.sin(a);
      g.fillStyle = `rgba(255,255,255,${0.62 * face})`;
      g.fillRect(x, i % 9 === 0 ? 0 : height * 0.22, Math.max(0.5, 1.6 * face), i % 9 === 0 ? height : height * 0.56);
    }
    const shade = g.createLinearGradient(0, 0, width, 0);
    shade.addColorStop(0, 'rgba(0,0,0,.62)');
    shade.addColorStop(0.28, 'rgba(0,0,0,0)');
    shade.addColorStop(0.72, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,.62)');
    g.fillStyle = shade;
    g.fillRect(0, 0, width, height);
  }
  new ResizeObserver(() => ((drawn = NaN), draw())).observe(canvas);

  let last = 0;
  let when = 0;
  let speed = 0;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    last = e.clientX;
    when = e.timeStamp;
    speed = 0;
    o.coast(0);
    canvas.focus({ preventScroll: true });
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    const d = (e.clientX - last) * RAD_PER_PX;
    const dt = Math.max(1, e.timeStamp - when) / 1000;
    speed = 0.6 * speed + 0.4 * (d / dt);
    last = e.clientX;
    when = e.timeStamp;
    o.turn(d);
  });
  canvas.addEventListener('pointerup', (e) => {
    if (e.timeStamp - when < 60 && Math.abs(speed) > 0.4) o.coast(speed);
  });
  canvas.addEventListener('keydown', (e) => {
    const step = (e.shiftKey ? 15 : 3) * (Math.PI / 180);
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') o.turn(step);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') o.turn(-step);
    else return;
    e.preventDefault();
  });

  const spin = button('', o.spin, { class: 'spin' });
  const el = h('div', { class: `turn${o.w ? ' through-w' : ''}` }, h('span', { class: 'plane' }, o.label), canvas, spin);
  const setSpin = (dir: number) => {
    spin.dataset.dir = String(dir);
    spin.setAttribute('aria-label', `Spin ${o.label}: ${dir === 0 ? 'off' : dir > 0 ? 'forwards' : 'backwards'}`);
    spin.title = 'Keep spinning: forwards, backwards, off';
  };
  setSpin(0);
  return {
    el,
    roll(a) {
      angle = a;
      draw();
      canvas.setAttribute('aria-valuenow', String(Math.round((((a * 180) / Math.PI) % 360 + 360) % 360)));
    },
    setSpin,
  };
}
