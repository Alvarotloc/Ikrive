import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import outfit600 from '@fontsource/outfit/files/outfit-latin-600-normal.woff?url';
import outfit700 from '@fontsource/outfit/files/outfit-latin-700-normal.woff?url';
import jakarta400 from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff?url';
import jakarta600 from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-600-normal.woff?url';
import { REPORT_FONT_FILES, type ReportFontFile } from '@ikrive/shared';
import { woffToSfnt } from '@ikrive/shared/sale-report-pdf';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fonts } from './sale-report-pdf';

const require = createRequire(import.meta.url);

const woffOf = (font: ReportFontFile) =>
  readFileSync(require.resolve(`@fontsource/${font.family}/files/${font.file}`));

/** Serves the `.woff` of `@fontsource` named like the last segment of the URL, as the asset would be. */
function serveFonts() {
  const fetch = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    const font = REPORT_FONT_FILES.find(({ file }) => url.endsWith(`/${file}`));
    if (!font) return new Response(null, { status: 404 });
    return new Response(woffOf(font));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('local sale report fonts', () => {
  it('serves the report fonts as sfnt data urls', async () => {
    const fetch = serveFonts();

    for (const font of REPORT_FONT_FILES) {
      const url = await fonts(font);

      expect(url.startsWith('data:font/ttf;base64,'), font.file).toBe(true);
      const sfnt = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      expect(sfnt.readUInt32BE(0), font.file).toBe(0x00010000);
      expect(sfnt.equals(woffToSfnt(woffOf(font))), font.file).toBe(true);
    }
    // The asset URL of each font, once.
    expect(fetch.mock.calls.map(([input]) => String(input))).toEqual([
      outfit600,
      outfit700,
      jakarta400,
      jakarta600,
    ]);
  });

  it('rejects a font whose asset is not served', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 })),
    );

    await expect(fonts(REPORT_FONT_FILES[0])).rejects.toThrow(`Report font ${outfit600}: 404`);
  });
});
