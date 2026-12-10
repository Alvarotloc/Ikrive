import { unzlibSync } from 'fflate';

/**
 * WOFF 1.0 to sfnt (TrueType), in memory. fontkit, under react-pdf, inflates the whole glyph table of a WOFF
 * font again for each glyph it reads (with `tiny-inflate`, in JavaScript); with sfnt it reads the bytes as
 * they are. Plain JavaScript (fflate, `btoa`), so it runs the same in Node and in the WebView.
 */

const WOFF_SIGNATURE = 0x774f4646; // 'wOFF'
const WOFF_HEADER_SIZE = 44;
const WOFF_ENTRY_SIZE = 20;
const SFNT_HEADER_SIZE = 12;
const SFNT_ENTRY_SIZE = 16;

const align4 = (length: number) => (length + 3) & ~3;

/** Bytes of the WOFF table `tag`, inflated to `origLength`. Throws if they are not. */
function tableData(woff: Uint8Array, tag: string, offset: number, compLength: number, origLength: number) {
  const data = woff.subarray(offset, offset + compLength);
  if (data.length !== compLength || compLength > origLength) {
    throw new Error(`WOFF table ${tag} is truncated or malformed`);
  }
  if (compLength === origLength) return data;
  let inflated: Uint8Array;
  try {
    // One byte of room: fflate stops at the end of `out`, so a longer table would look complete.
    inflated = unzlibSync(data, { out: new Uint8Array(origLength + 1) });
  } catch (error) {
    throw new Error(`WOFF table ${tag} does not inflate`, { cause: error });
  }
  if (inflated.length !== origLength) {
    throw new Error(`WOFF table ${tag} inflates to ${inflated.length} bytes instead of ${origLength}`);
  }
  return inflated;
}

/** sfnt (TrueType) with the tables of `woff`, inflated. Throws if `woff` is not WOFF or a table does not inflate to its `origLength`. */
export function woffToSfnt(woff: Uint8Array): Uint8Array {
  if (woff.length < WOFF_HEADER_SIZE) throw new Error('Not a WOFF font: too short');
  const input = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  if (input.getUint32(0) !== WOFF_SIGNATURE) throw new Error('Not a WOFF font: wrong signature');
  const flavor = input.getUint32(4);
  const numTables = input.getUint16(12);
  if (woff.length < WOFF_HEADER_SIZE + numTables * WOFF_ENTRY_SIZE) {
    throw new Error('Not a WOFF font: truncated table directory');
  }

  // The tables in the order of the WOFF directory (sorted by tag), each one padded to 4 bytes.
  const tables: { tag: number; checksum: number; data: Uint8Array }[] = [];
  for (let index = 0; index < numTables; index++) {
    const entry = WOFF_HEADER_SIZE + index * WOFF_ENTRY_SIZE;
    const tag = input.getUint32(entry);
    const name = String.fromCharCode(tag >>> 24, (tag >>> 16) & 0xff, (tag >>> 8) & 0xff, tag & 0xff);
    const data = tableData(
      woff,
      name,
      input.getUint32(entry + 4),
      input.getUint32(entry + 8),
      input.getUint32(entry + 12),
    );
    tables.push({ tag, checksum: input.getUint32(entry + 16), data });
  }

  let size = SFNT_HEADER_SIZE + numTables * SFNT_ENTRY_SIZE;
  for (const table of tables) size += align4(table.data.length);
  const sfnt = new Uint8Array(size);
  const output = new DataView(sfnt.buffer);

  let power = 1;
  let entrySelector = 0;
  while (power * 2 <= numTables) {
    power *= 2;
    entrySelector++;
  }
  output.setUint32(0, flavor);
  output.setUint16(4, numTables);
  output.setUint16(6, power * 16);
  output.setUint16(8, entrySelector);
  output.setUint16(10, numTables * 16 - power * 16);

  let offset = SFNT_HEADER_SIZE + numTables * SFNT_ENTRY_SIZE;
  tables.forEach((table, index) => {
    const entry = SFNT_HEADER_SIZE + index * SFNT_ENTRY_SIZE;
    output.setUint32(entry, table.tag);
    output.setUint32(entry + 4, table.checksum);
    output.setUint32(entry + 8, offset);
    output.setUint32(entry + 12, table.data.length);
    sfnt.set(table.data, offset);
    offset += align4(table.data.length);
  });
  return sfnt;
}

/** Bytes per `btoa` call: a multiple of 3, so the chunks join without padding in between. */
const BASE64_CHUNK = 0x6000;

/** Base64 of `bytes` with `btoa` (global in Node and in browsers), by chunks to keep the strings short. */
function base64(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let start = 0; start < bytes.length; start += BASE64_CHUNK) {
    const chunk = bytes.subarray(start, start + BASE64_CHUNK);
    parts.push(btoa(String.fromCharCode(...chunk)));
  }
  return parts.join('');
}

/** `data:font/ttf;base64,…` of `woffToSfnt(woff)`: what react-pdf loads in Node and in the browser. */
export function reportFontDataUrl(woff: Uint8Array): string {
  return `data:font/ttf;base64,${base64(woffToSfnt(woff))}`;
}
