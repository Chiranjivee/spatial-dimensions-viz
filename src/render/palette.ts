import * as THREE from 'three';

export type ThemeName = 'light' | 'dark';

export interface Theme {
  ground: string;
  /** Floor colour under the object. */
  pool: string;
  /** The two ends of the w axis, and its middle. */
  kata: string;
  mid: string;
  /** The middle again, for broad surfaces rather than wires. */
  sheet: string;
  ana: string;
  /** Five stops round the colour wheel, for telling parts apart. */
  wheel: string[];
  ambient: number;
  key: number;
  gloss: number;
  shadow: number;
}

/** Tinted acrylic and painted wire in a white room, or the same room with the lights down. */
export const THEMES: Record<ThemeName, Theme> = {
  light: {
    ground: '#ffffff', pool: '#eceef0', kata: '#0057d9', mid: '#23272b', sheet: '#aeb6bc', ana: '#ff3d14',
    wheel: ['#ff3d14', '#ffb300', '#00a37a', '#0057d9', '#9b2fae'],
    ambient: 0.62, key: 0.55, gloss: 0.35, shadow: 0.34,
  },
  dark: {
    ground: '#0b0c0e', pool: '#1a1d21', kata: '#3f94ff', mid: '#ecebe6', sheet: '#c9c8c3', ana: '#ff5a2e',
    wheel: ['#ff5a2e', '#ffc13b', '#2fd0a0', '#3f94ff', '#cf6bdf'],
    ambient: 0.42, key: 0.72, gloss: 0.4, shadow: 0.75,
  },
};

type Lab = [number, number, number];
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function oklab(hex: string): Lab {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function fromOklab([L, a, b]: Lab): number[] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => toSrgb(Math.min(1, Math.max(0, c))));
}

/** Colour at a position round the wheel, 0–1, as sRGB bytes. */
export function wheelColour(theme: ThemeName, turn: number): [number, number, number] {
  const stops = THEMES[theme].wheel;
  const x = (((turn % 1) + 1) % 1) * stops.length;
  const i = Math.floor(x);
  const f = x - i;
  const a = oklab(stops[i % stops.length]);
  const b = oklab(stops[(i + 1) % stops.length]);
  return fromOklab(a.map((v, k) => v + (b[k] - v) * f) as Lab).map((c) => Math.round(c * 255)) as [number, number, number];
}

export function wheelTexture(theme: ThemeName) {
  const data = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) data.set([...wheelColour(theme, i / 256), 255], i * 4);
  const t = new THREE.DataTexture(data, 256, 1, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
