import { addModel, ITEMS, OPTION_SETS } from '../shapes/catalog';
import type { ParamValue, Shape } from '../shapes/types';
import type { AppState, Store } from '../state';
import { diagramControl } from './diagram';
import { button, choice, h, select, slider, toggle } from './dom';

export interface PanelActions {
  mirror(axis: number): void;
  turnOver(): void;
  throughCentre(): void;
  image(): void;
  model(): void;
  link(): void;
  /** The person changed a setting by hand. `blocked` says what stopped it short. */
  edited(blocked?: string): void;
}

const percent = (v: number) => `${Math.round(v * 100)}%`;

export function panel(store: Store, act: PanelActions) {
  const s = store.state;
  const set = (p: Partial<AppState>) => store.set(p);

  // Shape settings, rebuilt whenever another object is picked.
  const shapeBox = h('div');
  const error = h('p', { class: 'error', role: 'alert' });
  const shapeSection = h('section', {}, h('h2', {}, 'Shape'), shapeBox, error);
  let syncers = new Map<string, (v: never) => void>();
  let builtFor = '';

  function buildParams(id: string) {
    builtFor = id;
    syncers = new Map();
    shapeBox.replaceChildren();
    const specs = ITEMS.get(id)?.params ?? [];
    shapeSection.hidden = !specs.length;
    const put = (key: string, v: ParamValue) => {
      const from = store.state.params;
      const to = { ...from, [key]: v, ...OPTION_SETS[`${id}.${key}`]?.[String(v)] };
      const limit = ITEMS.get(id)?.limit?.(from, to);
      act.edited(limit?.blocked);
      set({ params: limit?.params ?? to });
    };
    for (const p of specs) {
      const value = store.state.params[p.key];
      if (p.type === 'range') {
        const c = slider({ ...p, value: Number(value), input: (v) => put(p.key, v) });
        shapeBox.append(c.el);
        syncers.set(p.key, c.sync as never);
      } else if (p.type === 'select') {
        const c = select({ ...p, value: String(value), input: (v) => put(p.key, v) });
        shapeBox.append(c.el);
        syncers.set(p.key, c.sync as never);
      } else if (p.type === 'diagram') {
        const c = diagramControl(String(value), (v) => put(p.key, v));
        shapeBox.append(c.el);
        syncers.set(p.key, c.sync as never);
      } else if (p.type === 'formula') {
        const input = h('input', { type: 'text', id: `f-${p.key}`, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off' });
        input.value = String(value);
        input.addEventListener('input', () => put(p.key, input.value));
        shapeBox.append(h('div', { class: 'field formula' }, h('label', { for: input.id }, p.label), input));
        if (p.examples) shapeBox.append(h('div', { class: 'examples', role: 'group', 'aria-label': 'Examples' }, ...p.examples.map((x) => button(x, () => put(p.key, x)))));
        syncers.set(p.key, ((v: string) => {
          if (input.value !== v) input.value = v;
        }) as never);
      } else {
        const input = h('input', { type: 'file', id: `f-${p.key}`, accept: p.accept });
        input.addEventListener('change', async () => {
          const f = input.files?.[0];
          if (!f) return;
          try {
            addModel(f.name, await f.text());
            fail('');
            put(p.key, f.name);
          } catch (e) {
            fail((e as Error).message);
          }
        });
        shapeBox.append(h('div', { class: 'field file' }, h('label', { for: input.id }, p.label), input));
      }
    }
  }
  const fail = (m: string) => (error.textContent = m);

  // Projection
  const view = choice({
    label: 'What you see', value: s.view, input: (v) => set({ view: v }),
    options: [
      { value: 'shadow', label: 'Projection', title: 'The whole object, cast into 3D' },
      { value: 'slice', label: 'Slice', title: 'Only what lies in our 3D space' },
      { value: 'both', label: 'Both', title: 'The slice inside its projection' },
    ],
  });
  const projection = choice({
    label: 'Cast from 4D by', value: s.projection, input: (v) => set({ projection: v }),
    options: [
      { value: 'perspective', label: 'Perspective', title: 'Things nearer in w look larger' },
      { value: 'parallel', label: 'Parallel', title: 'Drop w and keep the rest' },
      { value: 'stereographic', label: 'Stereo', title: 'Stereographic: wrap onto a 3-sphere, then unroll it. Straight edges become arcs' },
    ],
  });
  const eye = slider({ label: '4D eye distance', min: 1.05, max: 8, step: 0.01, value: s.eye, show: (v) => v.toFixed(2), input: (v) => set({ eye: v }) });
  const sliceNote = h('p', { class: 'note' }, 'This solid is drawn as a slice only. Move along w or turn it to see the rest.');

  // Invert
  const mirrors = ['x', 'y', 'z', 'w'].map((a, i) => button(a, () => act.mirror(i), { 'aria-label': `Mirror along ${a}`, title: `Reflect ${a} to −${a}`, class: a === 'w' ? 'w' : '' }));
  const hand = h('p', { class: 'hand', 'aria-live': 'polite' });
  const inside = slider({ label: 'Inside out', min: 0, max: 1, step: 0.005, value: s.invert, show: percent, input: (v) => set({ invert: v }) });
  const centre = slider({ label: 'Centre along w', min: -0.9, max: 0.9, step: 0.01, value: s.invertCentre, show: (v) => v.toFixed(2), input: (v) => set({ invertCentre: v }) });
  const noInvert = h('p', { class: 'note' }, 'Inside out is off here: this solid covers the centre, so it would fill all of space.');
  const dual = toggle('Swap corners for cells (dual)', s.dual, (v) => set({ dual: v }));

  // Appearance
  const edges = toggle('Edges', s.edges, (v) => set({ edges: v }));
  const corners = toggle('Corners', s.corners, (v) => set({ corners: v }));
  const faces = toggle('Faces', s.faces, (v) => set({ faces: v }));
  const parts = h('div', { class: 'toggles' }, edges.el, corners.el, faces.el);
  const thickness = slider({ label: 'Line thickness', min: 0.2, max: 4, step: 0.05, value: s.thickness, show: (v) => `${v.toFixed(2)}×`, input: (v) => set({ thickness: v }) });
  const opacity = slider({ label: 'Face opacity', min: 0.02, max: 1, step: 0.01, value: s.opacity, show: percent, input: (v) => set({ opacity: v }) });
  const shrink = slider({ label: 'Pull cells apart', min: 0, max: 0.9, step: 0.01, value: s.shrink, show: percent, input: (v) => set({ shrink: v }) });
  const colour = choice({
    label: 'Colour shows', value: s.colour, input: (v) => set({ colour: v }),
    options: [
      { value: 'w', label: 'Depth in w', title: 'In a slice: which way each cut cell faces along w' },
      { value: 'part', label: 'Parts', title: 'Which family each part belongs to' },
      { value: 'fibre', label: 'Fibres', title: 'Bands that follow the Hopf fibration, fixed to the object' },
    ],
  });
  const lights = toggle('Lights down', s.theme === 'dark', (v) => set({ theme: v ? 'dark' : 'light' }));
  const floor = toggle('Floor shadow', s.floor, (v) => set({ floor: v }));

  const el = h(
    'div',
    { class: 'panel-body' },
    shapeSection,
    h('section', {}, h('h2', {}, 'Projection'), view.el, sliceNote, projection.el, eye.el),
    h(
      'section', {}, h('h2', {}, 'Invert'),
      h('div', { class: 'mirror-row' }, h('span', {}, 'Mirror'), ...mirrors),
      h('div', { class: 'pair' },
        button('Turn over through\u00a0w', act.turnOver, { title: 'Half a turn in the xw plane' }),
        button('Through the centre', act.throughCentre, { title: 'Send every point to its opposite. In 4D that is just two half-turns' })),
      hand, inside.el, centre.el, noInvert, dual.el,
    ),
    h('section', {}, h('h2', {}, 'Appearance'), parts, colour.el, opacity.el, thickness.el, shrink.el, h('div', { class: 'toggles' }, lights.el, floor.el)),
    h('section', {}, h('h2', {}, 'Save'),
      h('div', { class: 'pair three' },
        button('Image', act.image, { title: 'Download a PNG of the stage' }),
        button('3D model', act.model, { title: 'Download what you see as an OBJ file' }),
        button('Copy link', act.link, { title: 'A link that reopens this exact view' }))),
  );

  return {
    el,
    fail,
    /** What a flat 3D object looks like right now: itself, or its mirror image. */
    hand: (t: string) => {
      if (hand.textContent !== t) hand.textContent = t;
    },
    sync(st: AppState, shape: Shape | null) {
      if (builtFor !== st.item) buildParams(st.item);
      for (const [k, f] of syncers) f(st.params[k] as never);
      // Marched solids have no projection, unless they come with a mesh as well.
      const field = !!shape?.field && !shape.solid;
      const flat = st.view === 'slice';
      view.sync(st.view);
      view.el.hidden = field;
      sliceNote.hidden = !field;
      projection.sync(st.projection);
      projection.el.hidden = field || flat;
      eye.sync(st.eye);
      eye.el.hidden = field || flat || st.projection !== 'perspective';
      const solidCentre = !!shape?.field?.coversCentre;
      (projection.inputs[2].parentElement as HTMLElement).hidden = !!shape?.solid;
      inside.sync(st.invert);
      inside.el.hidden = solidCentre;
      noInvert.hidden = !solidCentre;
      centre.sync(st.invertCentre);
      centre.el.hidden = solidCentre || st.invert === 0;
      dual.sync(st.dual);
      dual.el.hidden = !shape?.polytope?.cells.length || st.item === 'flake';
      edges.sync(st.edges);
      corners.sync(st.corners);
      corners.el.hidden = !shape?.polytope;
      faces.sync(st.faces);
      const sheets = !!(shape?.surface || shape?.solid || shape?.polytope?.faces.length);
      faces.el.hidden = !sheets || flat;
      const wires = !!(shape?.polytope || shape?.segments);
      parts.hidden = field || !wires;
      thickness.sync(st.thickness);
      thickness.el.hidden = field || !wires;
      opacity.sync(st.opacity);
      opacity.el.hidden = field || !sheets || !st.faces || (flat && !shape?.solid?.seeThrough);
      shrink.sync(st.shrink);
      shrink.el.hidden = field || flat || !shape?.polytope?.cells.length;
      colour.sync(st.colour);
      (colour.inputs[2].parentElement as HTMLElement).hidden = !!shape?.field;
      colour.inputs[1].nextElementSibling!.textContent = shape?.solid ? 'Real colours' : 'Parts';
      lights.sync(st.theme === 'dark');
      floor.sync(st.floor);
    },
  };
}
