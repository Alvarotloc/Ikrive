import { Font, pdf } from '@react-pdf/renderer';
import type { SaleReport } from '../domain/sale-report';
import {
  REPORT_FONT_FILES,
  REPORT_FONTS,
  type ReportFontFamily,
  type ReportFontFile,
} from '../domain/sale-report-fonts';
import { SaleReportDocument } from './document';

/**
 * Where react-pdf loads a report font from: a path on disk (Node), a URL or a base64 data URL; the API and the
 * local mode give it sfnt data URLs (`reportFontDataUrl`), which fontkit reads without inflating anything.
 * Asynchronous when the source has to be fetched first. Injected, so this module never reads the disk on its
 * own.
 */
export type ReportFontSource = (font: ReportFontFile) => string | Promise<string>;

/** The registration done or under way; `null` until the first report, and again if it failed. */
let registration: Promise<void> | null = null;

async function register(fonts: ReportFontSource): Promise<void> {
  // Every source is resolved before `Font.register`: a font that fails leaves nothing registered.
  const sources = await Promise.all(
    REPORT_FONT_FILES.map(async (font) => ({ font, src: await fonts(font) })),
  );
  const fontsOf = (family: ReportFontFamily) =>
    sources
      .filter(({ font }) => font.family === family)
      .map(({ font, src }) => ({ src, fontWeight: font.weight }));
  Font.register({ family: REPORT_FONTS.display, fonts: fontsOf('outfit') });
  Font.register({ family: REPORT_FONTS.text, fonts: fontsOf('plus-jakarta-sans') });
  // Words are never split with hyphens: titles, plates and VINs must stay readable.
  Font.registerHyphenationCallback((word) => [word]);
}

/**
 * Registers the report fonts once (`Font` is global state of react-pdf): later sources are ignored. If a
 * source fails, nothing is registered and the next call tries again.
 */
export function registerReportFonts(fonts: ReportFontSource): Promise<void> {
  if (!registration) {
    registration = register(fonts).catch((error: unknown) => {
      registration = null;
      throw error;
    });
  }
  return registration;
}

/**
 * Renders a built sale report to a PDF with `pdf().toBlob()`, which both the Node and the browser builds
 * of react-pdf provide. CPU-bound: hundreds of milliseconds on the calling thread.
 */
export async function renderSaleReportPdf(report: SaleReport, fonts: ReportFontSource): Promise<Uint8Array> {
  await registerReportFonts(fonts);
  const blob = await pdf(<SaleReportDocument report={report} />).toBlob();
  return new Uint8Array(await blob.arrayBuffer());
}
