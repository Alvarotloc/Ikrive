import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { ReportFontFamily } from '@ikrive/shared';
import { type ReportFontSource, reportFontDataUrl } from '@ikrive/shared/sale-report-pdf';

const require = createRequire(import.meta.url);

/**
 * Path of a report `.woff`, which `createReportFontSource` reads. The `dist/` bundle ships
 * them in `fonts/` next to the module (the image does not install `@fontsource/*`); from `src/` (tsx,
 * vitest) they are resolved from the package.
 */
export function resolveReportFont(
  family: ReportFontFamily,
  file: string,
  bundledDir: URL = new URL('./fonts/', import.meta.url),
): string {
  const bundled = fileURLToPath(new URL(file, bundledDir));
  if (existsSync(bundled)) return bundled;
  return require.resolve(`@fontsource/${family}/files/${file}`);
}

/**
 * Report fonts as sfnt data URLs, read and converted once per font (`resolveReportFont`): fontkit would
 * inflate the whole glyph table of a `.woff` again for each glyph.
 */
export function createReportFontSource(read: (path: string) => Uint8Array = readFileSync): ReportFontSource {
  const urls = new Map<string, string>();
  return (font) => {
    let url = urls.get(font.file);
    if (url === undefined) {
      url = reportFontDataUrl(read(resolveReportFont(font.family, font.file)));
      urls.set(font.file, url);
    }
    return url;
  };
}
