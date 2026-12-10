/**
 * The chunk of the local sale report PDF: the shared module (react-pdf, pdf-lib) and the report fonts, read
 * from their asset URLs and converted to sfnt. Loaded only with `import()` (`LocalDeps.saleReportPdf`); the
 * web build sends it to `assets/native/`, out of the service worker's precache (`NATIVE_ONLY_ENTRIES`).
 */
import outfit600 from '@fontsource/outfit/files/outfit-latin-600-normal.woff?url';
import outfit700 from '@fontsource/outfit/files/outfit-latin-700-normal.woff?url';
import jakarta400 from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff?url';
import jakarta600 from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-600-normal.woff?url';
import type { ReportFontFile } from '@ikrive/shared';
import { type ReportFontSource, reportFontDataUrl } from '@ikrive/shared/sale-report-pdf';

export { generateSaleReportPdf } from '@ikrive/shared/sale-report-pdf';

/** Typed by file name, so a font added to `REPORT_FONT_FILES` without its URL fails the typecheck. */
const FONT_URLS: Record<ReportFontFile['file'], string> = {
  'outfit-latin-600-normal.woff': outfit600,
  'outfit-latin-700-normal.woff': outfit700,
  'plus-jakarta-sans-latin-400-normal.woff': jakarta400,
  'plus-jakarta-sans-latin-600-normal.woff': jakarta600,
};

/**
 * The `.woff` of the asset as an sfnt data URL: fontkit would inflate the whole glyph table of a `.woff` again
 * for each glyph. Called once per font (react-pdf keeps the registered fonts); a font that fails to load is
 * requested again with the next report.
 */
export const fonts: ReportFontSource = async (font) => {
  const url = FONT_URLS[font.file];
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Report font ${url}: ${response.status}`);
  return reportFontDataUrl(new Uint8Array(await response.arrayBuffer()));
};
