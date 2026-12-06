import { contrastRatio } from './contrast';

/*
 * The two inks a tick can take: the dark ground and the light surface. Literal
 * rather than `var(--t-*)` on purpose — those tokens swap with the theme, but a
 * swatch doesn't, so the tick has to follow the swatch and nothing else.
 */
const DARK = '#161826';
const LIGHT = '#fdfdff';

/**
 * The colour of the tick drawn inside the selected list-colour swatch.
 *
 * No single ink clears 3:1 across the whole palette — Lilac wants dark, Indigo
 * wants light — so it is chosen per swatch, by score rather than by a luminance
 * cut-off that would quietly go wrong when the palette changes.
 */
export function swatchTick(hex: string): string {
  return contrastRatio(DARK, hex) >= contrastRatio(LIGHT, hex) ? DARK : LIGHT;
}
