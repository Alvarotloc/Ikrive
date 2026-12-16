import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Colours come from `index.css` itself, so a change to the palette is checked without copying it here.
const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8');

/** The `--name: value;` declarations of the first block that opens with `selector {`. */
function declarations(selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`index.css has no "${selector}" block`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return new Map(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name = '', value = '']) => [name, value.trim()]),
  );
}

const theme = declarations('@theme');
const light = declarations(':root');
// `.dark` only overrides some variables; the rest keep their `:root` value.
const dark = new Map([...light, ...declarations('.dark')]);

/** The hex colour behind a Tailwind colour (`accent-foreground` → `--color-accent-foreground` → `--accent-ink`). */
function color(token: string, palette: Map<string, string>): string {
  const reference = theme.get(`--color-${token}`)?.match(/^var\((--[\w-]+)\)$/)?.[1];
  if (!reference) throw new Error(`--color-${token} is not a var() in @theme`);
  const value = palette.get(reference);
  if (!value || !/^#[0-9a-f]{6}$/i.test(value)) {
    throw new Error(`${reference} is not an opaque #rrggbb colour: ${value}`);
  }
  return value;
}

/** WCAG 2.x relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((index) => {
    const channel = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio between two colours, from 1 to 21. */
function contrast(a: string, b: string): number {
  const [darker, lighter] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}

/** Text on an accent surface: `[text, surface, where]`. */
const PAIRS = [
  ['accent-foreground', 'accent', 'accent button, active navigation item, check icon, dossier placeholder'],
  ['accent-foreground', 'accent-strong', 'accent button on hover'],
  ['success', 'accent', 'status badge'],
  ['foreground', 'accent', 'welcome page icon'],
] as const;

describe('theme contrast', () => {
  it('computes the WCAG ratio', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });

  for (const [mode, palette] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    it.each(PAIRS)(`${mode}: %s on %s reaches WCAG AA (4.5:1) (%s)`, (text, surface) => {
      expect(contrast(color(text, palette), color(surface, palette))).toBeGreaterThanOrEqual(4.5);
    });

    // The accent button's inset ring (`accent-strong`) is what sets it apart from the surface it sits on, so it must
    // stand out from that surface more than the mint fill alone does. It is a subtle edge, not a 3:1 boundary.
    it.each(['card', 'background'] as const)(
      `${mode}: the accent button ring stands out from %s more than its fill`,
      (surface) => {
        const background = color(surface, palette);
        expect(contrast(color('accent-strong', palette), background)).toBeGreaterThan(
          contrast(color('accent', palette), background),
        );
      },
    );
  }
});
