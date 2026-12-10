import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPORT_FONT_FILES } from '@ikrive/shared';
import { woffToSfnt } from '@ikrive/shared/sale-report-pdf';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createReportFontSource, resolveReportFont } from '../src/modules/reports/pdf/fonts';

const FILE = 'outfit-latin-600-normal.woff';
const tempDirs: string[] = [];

/** Temporary directory as the `URL` (with trailing slash) that `resolveReportFont` expects. */
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'ikrive-fonts-'));
  tempDirs.push(dir);
  return { dir, url: pathToFileURL(`${dir}${sep}`) };
}

describe('report fonts', () => {
  afterAll(() => {
    for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  });

  it('uses the bundled font file when it exists next to the module', () => {
    const { dir, url } = tempDir();
    writeFileSync(join(dir, FILE), 'woff');

    expect(resolveReportFont('outfit', FILE, url)).toBe(join(dir, FILE));
  });

  it('falls back to the @fontsource package when there is no bundled font', () => {
    const { url } = tempDir();

    const path = resolveReportFont('outfit', FILE, url);

    expect(path).toContain(join('@fontsource', 'outfit', 'files', FILE));
    expect(existsSync(path)).toBe(true);
  });

  it('serves the report fonts as sfnt data urls', async () => {
    const fonts = createReportFontSource();

    for (const font of REPORT_FONT_FILES) {
      const url = await fonts(font);

      expect(url.startsWith('data:font/ttf;base64,'), font.file).toBe(true);
      const sfnt = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      expect(sfnt.readUInt32BE(0), font.file).toBe(0x00010000);
      const woff = readFileSync(resolveReportFont(font.family, font.file));
      expect(sfnt.equals(woffToSfnt(woff)), font.file).toBe(true);
    }
  });

  it('reads and converts each font once', async () => {
    const read = vi.fn((path: string) => readFileSync(path));
    const fonts = createReportFontSource(read);

    for (const font of REPORT_FONT_FILES) {
      const first = await fonts(font);
      expect(await fonts(font), font.file).toBe(first);
    }

    expect(read).toHaveBeenCalledTimes(REPORT_FONT_FILES.length);
    expect(read.mock.calls.map(([path]) => basename(path))).toEqual(
      REPORT_FONT_FILES.map((font) => font.file),
    );
  });
});
