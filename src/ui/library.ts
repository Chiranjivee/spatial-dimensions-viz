import { CATALOG } from '../shapes/catalog';
import { button, h } from './dom';
import type { Thumb } from './thumbs.worker';

export function library(pick: (id: string) => void) {
  const rows = new Map<string, { row: HTMLButtonElement; canvas: HTMLCanvasElement }>();
  const drawn = new Map<string, Thumb>();
  const list = h('nav', { 'aria-label': 'Objects' });
  for (const g of CATALOG) {
    const ul = h('ul');
    for (const item of g.items) {
      const canvas = h('canvas', { width: 80, height: 80, 'aria-hidden': 'true' });
      const row = button(null, () => pick(item.id));
      row.append(canvas, h('span', {}, item.name));
      rows.set(item.id, { row, canvas });
      ul.append(h('li', {}, row));
    }
    list.append(h('section', {}, h('h2', {}, g.name), ul));
  }

  const worker = new Worker(new URL('./thumbs.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<Thumb>) => {
    drawn.set(e.data.id, e.data);
    paint(e.data);
    if (drawn.size === rows.size) worker.terminate();
  };
  for (const id of rows.keys()) worker.postMessage(id);

  function paint(t: Thumb) {
    const { canvas, row } = rows.get(t.id)!;
    const css = getComputedStyle(row);
    const g = canvas.getContext('2d')!;
    const S = canvas.width;
    g.clearRect(0, 0, S, S);
    const [kata, mid, ana] = ['--kata', '--text', '--ana'].map((v) => css.getPropertyValue(v));
    if (t.lines) {
      const l = t.lines;
      const n = l.length / 5;
      g.lineWidth = n > 1200 ? 0.6 : n > 300 ? 1 : 1.6;
      g.globalAlpha = n > 1200 ? 0.5 : 0.85;
      for (const [colour, lo, hi] of [[kata, -9, -0.25], [mid, -0.25, 0.25], [ana, 0.25, 9]] as [string, number, number][]) {
        g.strokeStyle = colour;
        g.beginPath();
        for (let i = 0; i < l.length; i += 5) {
          if (l[i + 4] < lo || l[i + 4] >= hi) continue;
          g.moveTo(S / 2 + l[i] * S * 0.46, S / 2 - l[i + 1] * S * 0.46);
          g.lineTo(S / 2 + l[i + 2] * S * 0.46, S / 2 - l[i + 3] * S * 0.46);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
    } else if (t.picture) {
      g.putImageData(new ImageData(t.picture, S, S), 0, 0);
    } else if (t.field) {
      const N = Math.sqrt(t.field.length);
      g.fillStyle = mid;
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const v = t.field[j * N + i];
          if (v < 0.12) continue;
          g.globalAlpha = Math.min(1, v);
          g.fillRect((i * S) / N, (j * S) / N, S / N + 0.3, S / N + 0.3);
        }
      g.globalAlpha = 1;
    }
  }

  return {
    el: list,
    sync(id: string) {
      for (const [k, { row }] of rows) row.setAttribute('aria-current', String(k === id));
    },
    reveal: (id: string) => rows.get(id)?.row.scrollIntoView({ block: 'nearest' }),
    repaint: () => drawn.forEach(paint),
  };
}
