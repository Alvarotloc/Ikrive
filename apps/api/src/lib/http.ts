import type { FastifyRequest } from 'fastify';

/**
 * `Content-Disposition` (RFC 6266) to download (`attachment`) or show (`inline`) a file: an ASCII
 * fallback for old clients plus the UTF-8 name encoded as an RFC 5987 `filename*` parameter.
 */
export function contentDisposition(
  filename: string,
  disposition: 'attachment' | 'inline' = 'attachment',
): string {
  const fallback = filename.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

/**
 * Whether a request URL, as written, belongs to the API (as opposed to the SPA and its static files).
 * Not for limits: other spellings (`/%61pi/`, the absolute form) reach the API too. See `isApiRoute`.
 */
export const isApiRequest = (url: string) => url.startsWith('/api/');

/** Whether the route the router matched belongs to the API, however the URL was written. */
export const isApiRoute = (request: FastifyRequest) => request.routeOptions.url?.startsWith('/api/') ?? false;
