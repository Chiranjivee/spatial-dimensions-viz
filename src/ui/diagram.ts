import { formatDiagram, parseDiagram, type Diagram } from '../shapes/coxeter';
import { h, select } from './dom';

const FAMILIES = [
  { value: '5,3,3', label: '120-cell and 600-cell' },
  { value: '3,4,3', label: '24-cell' },
  { value: '4,3,3', label: 'Tesseract and 16-cell' },
  { value: '3,3,3', label: '5-cell' },
  { value: '5,3,2', label: 'Prisms on the dodecahedron' },
  { value: '4,3,2', label: 'Prisms on the cube' },
  { value: '3,3,2', label: 'Prisms on the tetrahedron' },
];

/**
 * The Coxeter diagram as a control. Each dot is a mirror; a ringed dot is a
 * mirror the seed point stands clear of. Clicking dots walks through every
 * uniform shape in the family.
 */
export function diagramControl(value: string, input: (v: string) => void) {
  let d: Diagram = parseDiagram(value);
  const family = select({
    label: 'Mirror family',
    options: FAMILIES,
    value: d.branches.join(),
    input: (v) => {
      d = { ...d, branches: v.split(',') as Diagram['branches'] };
      fix();
      emit();
    },
  });
  const dots = [0, 1, 2, 3].map((i) =>
    h('button', {
      type: 'button',
      class: 'dot',
      onclick: () => {
        const rings = [...d.rings] as Diagram['rings'];
        rings[i] = !rings[i];
        if (!allowed({ ...d, rings })) return;
        d = { ...d, rings };
        emit();
      },
    }),
  );
  const links = [0, 1, 2].map(() => h('span', { class: 'link' }));
  const row = h('div', { class: 'mirrors', role: 'group', 'aria-label': 'Ringed mirrors' }, dots[0], links[0], dots[1], links[1], dots[2], links[2], dots[3]);

  const prism = () => d.branches[2] === '2';
  const allowed = (x: Diagram) => (prism() ? x.rings[3] && x.rings.slice(0, 3).some(Boolean) : x.rings.some(Boolean));
  function fix() {
    const rings = [...d.rings] as Diagram['rings'];
    if (prism()) {
      rings[3] = true;
      if (!rings.slice(0, 3).some(Boolean)) rings[0] = true;
    }
    d = { ...d, rings };
  }
  function draw() {
    dots.forEach((b, i) => {
      const on = d.rings[i];
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', `Mirror ${i + 1}${on ? ', ringed' : ''}`);
      const r = [...d.rings] as Diagram['rings'];
      r[i] = !r[i];
      b.disabled = !allowed({ ...d, rings: r });
    });
    // A 3 is the ordinary link, and a 2 means no link at all.
    links.forEach((l, i) => {
      l.textContent = d.branches[i] === '3' || d.branches[i] === '2' ? '' : d.branches[i];
      l.classList.toggle('none', d.branches[i] === '2');
    });
  }
  function emit() {
    draw();
    input(formatDiagram(d));
  }
  draw();
  return {
    el: h('div', { class: 'diagram' }, family.el, row, h('small', {}, 'Click the dots. Every pattern of rings makes a different shape.')),
    sync(v: string) {
      d = parseDiagram(v);
      family.sync(d.branches.join());
      draw();
    },
  };
}
