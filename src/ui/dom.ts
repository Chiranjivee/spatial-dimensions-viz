type Child = Node | string | null | undefined | false;
type Attrs = Record<string, unknown>;

/** Make an element. `on…` keys become listeners; everything else an attribute or property. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') e.className = String(v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, String(v));
  }
  e.append(...children.filter((c): c is Node | string => !!c || c === ''));
  return e;
}

let ids = 0;
export const uid = (p: string) => `${p}-${++ids}`;

export interface Control {
  el: HTMLElement;
  sync(value: never): void;
}

export function slider(o: { label: string; min: number; max: number; step: number; value: number; show?: (v: number) => string; hint?: string; input: (v: number) => void }) {
  const id = uid('r');
  const show = o.show ?? ((v: number) => String(+v.toFixed(3)));
  const out = h('output', { for: id });
  const input = h('input', { type: 'range', id, min: o.min, max: o.max, step: o.step });
  const sync = (v: number) => {
    if (document.activeElement !== input || Number(input.value) !== v) input.value = String(v);
    out.textContent = show(v);
    input.style.setProperty('--at', `${((v - o.min) / (o.max - o.min)) * 100}%`);
  };
  input.addEventListener('input', () => {
    const v = Number(input.value);
    sync(v);
    o.input(v);
  });
  sync(o.value);
  return { el: h('div', { class: 'slider' }, h('label', { for: id }, o.label), out, input, o.hint && h('small', {}, o.hint)), sync, input };
}

export function choice<T extends string>(o: { label: string; options: { value: T; label: string; title?: string }[]; value: T; input: (v: T) => void; hideLabel?: boolean }) {
  const name = uid('c');
  const inputs = o.options.map((op) => h('input', { type: 'radio', name, value: op.value, onchange: () => o.input(op.value) }));
  const sync = (v: T) => inputs.forEach((i) => (i.checked = i.value === v));
  sync(o.value);
  const el = h(
    'fieldset',
    { class: 'choice' },
    h('legend', { class: o.hideLabel ? 'unseen' : '' }, o.label),
    h('div', {}, ...o.options.map((op, i) => h('label', { title: op.title }, inputs[i], h('span', {}, op.label)))),
  );
  return { el, sync, inputs };
}

export function toggle(label: string, value: boolean, input: (v: boolean) => void) {
  const box = h('input', { type: 'checkbox', onchange: () => input(box.checked) }) as HTMLInputElement;
  box.checked = value;
  return { el: h('label', { class: 'toggle' }, box, h('span', {}, label)), sync: (v: boolean) => void (box.checked = v), box };
}

export function select(o: { label: string; options: { value: string; label: string }[]; value: string; input: (v: string) => void }) {
  const id = uid('s');
  const s = h('select', { id }, ...o.options.map((op) => h('option', { value: op.value }, op.label)));
  s.value = o.value;
  s.addEventListener('change', () => o.input(s.value));
  return { el: h('div', { class: 'field' }, h('label', { for: id }, o.label), s), sync: (v: string) => void (s.value = v) };
}

export const button = (label: Child, onclick: () => void, attrs: Attrs = {}) => h('button', { type: 'button', onclick, ...attrs }, label);
