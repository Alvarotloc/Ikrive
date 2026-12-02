/**
 * Leaves the SPA for `url` with a full navigation (`location.assign`), e.g. to the OIDC login of the API or
 * to the provider: those flows set cookies and redirect, which a `fetch` cannot follow. In its own module
 * because jsdom does not let tests spy on `location.assign`: they mock this one.
 */
export function goTo(url: string): void {
  location.assign(url);
}
