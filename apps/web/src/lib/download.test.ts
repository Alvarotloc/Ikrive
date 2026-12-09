// @vitest-environment jsdom
// The web path clicks a temporary `<a>`: it needs a DOM, unlike the rest of the pure-logic tests.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackImports } from '@/test/module-imports';
import { mockObjectUrls } from '@/test/render';
import { downloadBlob, openBlob, saveExportedFile } from './download';

const native = vi.hoisted(() => {
  const saveFile = vi.fn();
  const openFile = vi.fn();
  return { saveFile, openFile, module: () => ({ saveFile, openFile }) };
});
vi.mock('./native-files', () => native.module());
/** Whether `download.ts` imported `./native-files` in the current test. */
const nativeFiles = trackImports('@/lib/native-files', native.module);
const nativeExport = vi.hoisted(() => {
  const shareExportFile = vi.fn();
  return { shareExportFile, module: () => ({ shareExportFile }) };
});
vi.mock('./native-export', () => nativeExport.module());
/** Whether `download.ts` imported `./native-export` in the current test. */
const nativeExportModule = trackImports('@/lib/native-export', nativeExport.module);

/** Captures the temporary links that are clicked, with their attributes at click time. */
function captureClicks() {
  const clicked: { href: string; download: string; target: string; rel: string }[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push({
      href: this.getAttribute('href') ?? '',
      download: this.download,
      target: this.target,
      rel: this.rel,
    });
  });
  return clicked;
}

const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  native.saveFile.mockReset();
  native.openFile.mockReset();
  nativeExport.shareExportFile.mockReset();
});

describe('downloadBlob / openBlob on the web', () => {
  it('web: downloads through a temporary <a download> without loading the native module', async () => {
    const { createObjectURL } = mockObjectUrls();
    const clicked = captureClicks();

    await downloadBlob('invoice.pdf', pdf);

    expect(createObjectURL).toHaveBeenCalledWith(pdf);
    expect(clicked).toEqual([{ href: 'blob:1', download: 'invoice.pdf', target: '', rel: '' }]);
    expect(document.querySelector('a')).toBeNull();
    expect(nativeFiles.loaded).toBe(false);
  });

  it('web: opens in a new tab without loading the native module', async () => {
    mockObjectUrls();
    const clicked = captureClicks();

    await openBlob(pdf, 'invoice.pdf');

    expect(clicked).toEqual([{ href: 'blob:1', download: '', target: '_blank', rel: 'noopener' }]);
    expect(document.querySelector('a')).toBeNull();
    expect(nativeFiles.loaded).toBe(false);
  });

  it('web: saves an exported blob with downloadBlob', async () => {
    const { createObjectURL } = mockObjectUrls();
    const clicked = captureClicks();
    const zip = new Blob(['PK'], { type: 'application/zip' });

    await saveExportedFile({ blob: zip, fileName: 'ikrive-export-2026-03-01.zip' }, 'ikrive-export.zip');
    await saveExportedFile({ blob: zip, fileName: null }, 'ikrive-export.zip');

    expect(createObjectURL).toHaveBeenCalledWith(zip);
    expect(clicked.map((link) => link.download)).toEqual([
      'ikrive-export-2026-03-01.zip',
      'ikrive-export.zip',
    ]);
    expect(nativeFiles.loaded).toBe(false);
    expect(nativeExportModule.loaded).toBe(false);
  });
});

describe('downloadBlob / openBlob in the native app', () => {
  it('native: saves through native-files with the file name', async () => {
    vi.stubEnv('MODE', 'native');
    const clicked = captureClicks();
    native.saveFile.mockResolvedValue(undefined);

    await downloadBlob('invoice.pdf', pdf);

    expect(native.saveFile).toHaveBeenCalledExactlyOnceWith('invoice.pdf', pdf);
    expect(native.openFile).not.toHaveBeenCalled();
    expect(clicked).toEqual([]);
  });

  it('native: opens through native-files with the file name', async () => {
    vi.stubEnv('MODE', 'native');
    const clicked = captureClicks();
    native.openFile.mockResolvedValue(undefined);

    await openBlob(pdf, 'invoice.pdf');

    expect(native.openFile).toHaveBeenCalledExactlyOnceWith('invoice.pdf', pdf);
    expect(native.saveFile).not.toHaveBeenCalled();
    expect(clicked).toEqual([]);
  });

  it('native: rejects when the native module fails', async () => {
    vi.stubEnv('MODE', 'native');
    native.saveFile.mockRejectedValue(new Error('disk full'));
    native.openFile.mockRejectedValue(new Error('No app to open this file'));

    await expect(downloadBlob('invoice.pdf', pdf)).rejects.toThrow('disk full');
    await expect(openBlob(pdf, 'invoice.pdf')).rejects.toThrow('No app to open this file');
  });
});

describe('saveExportedFile in the native app', () => {
  it('native: shares a device file through native-export', async () => {
    vi.stubEnv('MODE', 'native');
    const clicked = captureClicks();
    nativeExport.shareExportFile.mockResolvedValue(undefined);
    const file = {
      fileName: 'ikrive-export-2026-03-01.zip',
      uri: 'file:///cache/exports/ikrive-export-2026-03-01.zip',
      path: 'exports/ikrive-export-2026-03-01.zip',
    };

    await saveExportedFile(file, 'ikrive-export.zip');

    expect(nativeExport.shareExportFile).toHaveBeenCalledExactlyOnceWith(file);
    expect(native.saveFile).not.toHaveBeenCalled();
    expect(clicked).toEqual([]);
  });

  it('native: saves an exported blob through native-files', async () => {
    vi.stubEnv('MODE', 'native');
    native.saveFile.mockResolvedValue(undefined);
    const zip = new Blob(['PK'], { type: 'application/zip' });

    await saveExportedFile({ blob: zip, fileName: 'ikrive-export-2026-03-01.zip' }, 'ikrive-export.zip');

    expect(native.saveFile).toHaveBeenCalledExactlyOnceWith('ikrive-export-2026-03-01.zip', zip);
    expect(nativeExport.shareExportFile).not.toHaveBeenCalled();
  });
});
