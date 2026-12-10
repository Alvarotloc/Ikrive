import { Font } from '@react-pdf/renderer';
import { describe, expect, it, vi } from 'vitest';
import { REPORT_FONT_FILES, REPORT_FONTS, type ReportFontFile } from '../domain/sale-report-fonts';
import { registerReportFonts } from './render';

/** A source per font (not loaded: registering only keeps it). */
const sourceOf = (font: ReportFontFile) => `data:font/ttf;base64,${btoa(font.file)}`;

describe('report font registration', () => {
  it('registers nothing when a source fails and tries again on the next report', async () => {
    const failing = vi.fn(async (font: ReportFontFile) => {
      if (font.weight === 700) throw new Error('fetch failed');
      return sourceOf(font);
    });

    await expect(registerReportFonts(failing)).rejects.toThrow('fetch failed');
    expect(Font.getRegisteredFontFamilies()).not.toContain(REPORT_FONTS.display);

    const working = vi.fn(sourceOf);
    await Promise.all([registerReportFonts(working), registerReportFonts(working)]);
    await registerReportFonts(failing);

    // Once for each font, even with two reports at the same time; later sources are ignored.
    expect(working).toHaveBeenCalledTimes(REPORT_FONT_FILES.length);
    expect(failing).toHaveBeenCalledTimes(REPORT_FONT_FILES.length);
    expect(Font.getRegisteredFontFamilies()).toEqual(
      expect.arrayContaining([REPORT_FONTS.display, REPORT_FONTS.text]),
    );
  });
});
