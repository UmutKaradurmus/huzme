import type { Color } from '../core/types';

export type Rgb = readonly [number, number, number];

/** Light colours by component mask. Additive overlaps of single components land close to the mixed entries. */
const LIGHT: readonly Rgb[] = [
  [0, 0, 0], [1, 0.07, 0.05], [0.1, 0.86, 0.2], [1, 0.66, 0.05],
  [0.06, 0.22, 1], [0.98, 0.14, 0.72], [0.05, 0.74, 0.95], [0.82, 0.70, 0.50],
];

export function lightColor(mask: Color): Rgb {
  return LIGHT[mask & 7]!;
}

/** Marks pieces that turn together. */
export const LINK: readonly Rgb[] = [[0.25, 0.95, 0.85], [0.8, 0.5, 1], [1, 0.6, 0.35]];
