import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createDocsAssets, DOCS_ASSET_FILES, resolveDocsAsset } from '../src/lib/docs-assets';

const FILE = 'swagger-ui-bundle.js';
const tempDirs: string[] = [];

/** Temporary directory as the `URL` (with trailing slash) that `resolveDocsAsset` expects. */
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'ikrive-docs-'));
  tempDirs.push(dir);
  return { dir, url: pathToFileURL(`${dir}${sep}`) };
}

describe('docs assets', () => {
  afterAll(() => {
    for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  });

  it('uses the bundled assets when they exist next to the module', () => {
    const { dir, url } = tempDir();
    writeFileSync(join(dir, FILE), 'bundle');

    expect(resolveDocsAsset(FILE, url)).toBe(join(dir, FILE));
  });

  it('falls back to swagger-ui-dist when there are no bundled assets', () => {
    const { url } = tempDir();

    for (const file of DOCS_ASSET_FILES) {
      const path = resolveDocsAsset(file, url);
      expect(path, file).toContain(join('swagger-ui-dist', file));
      expect(existsSync(path), file).toBe(true);
    }
  });

  it('reads each asset once', () => {
    const read = vi.fn((path: string) => readFileSync(path));
    const assets = createDocsAssets(read);

    for (const file of DOCS_ASSET_FILES) {
      const first = assets(file);
      expect(assets(file), file).toBe(first);
    }

    expect(read.mock.calls.map(([path]) => basename(path))).toEqual([...DOCS_ASSET_FILES]);
  });
});
