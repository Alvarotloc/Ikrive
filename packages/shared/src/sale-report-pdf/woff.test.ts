import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { REPORT_FONT_FILES, type ReportFontFile } from '../domain/sale-report-fonts';
import { expectSameBytes } from '../test/bytes';
import { reportFontDataUrl, woffToSfnt } from './woff';

const require = createRequire(import.meta.url);

/** The `.woff` of a report font, from `@fontsource`. */
const woffOf = (font: ReportFontFile) =>
  new Uint8Array(readFileSync(require.resolve(`@fontsource/${font.family}/files/${font.file}`)));

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

interface WoffEntry {
  tag: string;
  offset: number;
  compLength: number;
  origLength: number;
  checksum: number;
}

/** The table directory of a WOFF font, read here on its own and not with the code under test. */
function woffEntries(woff: Uint8Array): WoffEntry[] {
  const data = view(woff);
  return Array.from({ length: data.getUint16(12) }, (_, index) => {
    const entry = 44 + index * 20;
    return {
      tag: new TextDecoder('latin1').decode(woff.subarray(entry, entry + 4)),
      offset: data.getUint32(entry + 4),
      compLength: data.getUint32(entry + 8),
      origLength: data.getUint32(entry + 12),
      checksum: data.getUint32(entry + 16),
    };
  });
}

/** sfnt table checksum: the sum of its big-endian 32-bit words, `head` with `checkSumAdjustment` at 0. */
function tableChecksum(tag: string, table: Uint8Array): number {
  const padded = new Uint8Array((table.length + 3) & ~3);
  padded.set(table);
  if (tag === 'head') padded.fill(0, 8, 12);
  const data = view(padded);
  let sum = 0;
  for (let offset = 0; offset < padded.length; offset += 4) sum = (sum + data.getUint32(offset)) >>> 0;
  return sum;
}

describe('report fonts as sfnt', () => {
  it('converts each report font to sfnt with the same tables', () => {
    for (const font of REPORT_FONT_FILES) {
      const woff = woffOf(font);
      const entries = woffEntries(woff);

      const sfnt = woffToSfnt(woff);

      const data = view(sfnt);
      expect(data.getUint32(0), font.file).toBe(0x00010000);
      expect(data.getUint16(4), font.file).toBe(entries.length);
      expect(sfnt.length, font.file).toBe(view(woff).getUint32(16)); // totalSfntSize
      entries.forEach((entry, index) => {
        const record = 12 + index * 16;
        const tag = new TextDecoder('latin1').decode(sfnt.subarray(record, record + 4));
        const offset = data.getUint32(record + 8);
        const length = data.getUint32(record + 12);
        const table = sfnt.subarray(offset, offset + length);
        const stored = woff.subarray(entry.offset, entry.offset + entry.compLength);

        expect({ tag, checksum: data.getUint32(record + 4), length }, `${font.file} ${entry.tag}`).toEqual({
          tag: entry.tag,
          checksum: entry.checksum,
          length: entry.origLength,
        });
        expectSameBytes(
          table,
          entry.compLength < entry.origLength ? new Uint8Array(inflateSync(stored)) : stored,
        );
        expect(tableChecksum(tag, table), `${font.file} ${tag}`).toBe(entry.checksum);
      });
    }
  });

  it('encodes the sfnt as a ttf data url', () => {
    const woff = woffOf(REPORT_FONT_FILES[0]);

    const url = reportFontDataUrl(woff);

    const prefix = 'data:font/ttf;base64,';
    expect(url.startsWith(prefix)).toBe(true);
    expectSameBytes(new Uint8Array(Buffer.from(url.slice(prefix.length), 'base64')), woffToSfnt(woff));
  });

  it('rejects bytes that are not woff', () => {
    const woff = woffOf(REPORT_FONT_FILES[0]);
    const sfnt = woffToSfnt(woff);
    const renamed = woff.slice();
    renamed.set(new TextEncoder().encode('wOF2'), 0);

    expect(() => woffToSfnt(sfnt)).toThrow('Not a WOFF font');
    expect(() => woffToSfnt(renamed)).toThrow('Not a WOFF font');
    expect(() => woffToSfnt(new Uint8Array(8))).toThrow('Not a WOFF font');
  });

  it('rejects a table that does not inflate to its length', () => {
    const woff = woffOf(REPORT_FONT_FILES[0]);
    const index = woffEntries(woff).findIndex((entry) => entry.tag === 'glyf');
    const origLength = 44 + index * 20 + 12;
    const withLength = (delta: number) => {
      const altered = woff.slice();
      const data = view(altered);
      data.setUint32(origLength, data.getUint32(origLength) + delta);
      return altered;
    };

    // Longer and shorter than what the table inflates to.
    expect(() => woffToSfnt(withLength(-1))).toThrow('WOFF table glyf');
    expect(() => woffToSfnt(withLength(1))).toThrow('WOFF table glyf');
  });
});
