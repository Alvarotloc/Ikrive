import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

/** Files of `swagger-ui-dist` served by the reference page (`/api/docs`): no standalone preset nor source maps. */
export const DOCS_ASSET_FILES = ['swagger-ui-bundle.js', 'swagger-ui.css'] as const;

export type DocsAssetFile = (typeof DOCS_ASSET_FILES)[number];

/**
 * Path of a Swagger UI file. The `dist/` bundle ships them in `docs/` next to the module (the image does
 * not install `swagger-ui-dist`); from `src/` (tsx, vitest) they are resolved from the package.
 */
export function resolveDocsAsset(
  file: DocsAssetFile,
  bundledDir: URL = new URL('./docs/', import.meta.url),
): string {
  const bundled = fileURLToPath(new URL(file, bundledDir));
  if (existsSync(bundled)) return bundled;
  return require.resolve(`swagger-ui-dist/${file}`);
}

/** Contents of each Swagger UI file, read once (`resolveDocsAsset`) and kept in memory. */
export function createDocsAssets(
  read: (path: string) => Buffer = readFileSync,
): (file: DocsAssetFile) => Buffer {
  const contents = new Map<DocsAssetFile, Buffer>();
  return (file) => {
    let data = contents.get(file);
    if (data === undefined) {
      data = read(resolveDocsAsset(file));
      contents.set(file, data);
    }
    return data;
  };
}
