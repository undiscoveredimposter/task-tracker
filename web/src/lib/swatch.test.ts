import { LIST_COLORS } from '@tally/shared';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast';
import { swatchTick } from './swatch';

const AA_NON_TEXT = 3; // WCAG 1.4.11 — the tick is the selected state, not decoration

describe('swatchTick', () => {
  // The tick sits on the swatch, not on the page, and a swatch is the same hex
  // in both themes — so scoring it against the swatch alone covers light and
  // dark at once. That is the point of not taking a theme token here.
  it.each(LIST_COLORS.map((color) => [color.label, color.hex] as const))(
    'clears 3:1 on %s',
    (_label, hex) => {
      expect(contrastRatio(swatchTick(hex), hex)).toBeGreaterThanOrEqual(AA_NON_TEXT);
    },
  );

  it('goes dark on the light end of the palette', () => {
    expect(swatchTick('#b5abfc')).toBe('#161826');
  });

  it('goes light on the dark end of the palette', () => {
    expect(swatchTick('#353b80')).toBe('#fdfdff');
  });

  it('picks whichever ink is stronger, not a fixed threshold', () => {
    // Slate sits mid-way: both inks pass, the light one by a little more.
    const hex = '#75798c';
    const other = swatchTick(hex) === '#fdfdff' ? '#161826' : '#fdfdff';
    expect(contrastRatio(swatchTick(hex), hex)).toBeGreaterThanOrEqual(contrastRatio(other, hex));
  });
});
