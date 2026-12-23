/** Hues for up to five kinds of part, ordered so that the first few contrast most. */
const ORDER = [0, 0.6, 0.2, 0.4, 0.8];

export function kindHues(kinds: number[]): Map<number, number> {
  const present = [...new Set(kinds)].sort((a, b) => a - b);
  return new Map(present.map((k, i) => [k, present.length <= ORDER.length ? ORDER[i] : i / present.length]));
}
