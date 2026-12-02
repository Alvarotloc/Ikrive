import { afterEach, describe, expect, it, vi } from 'vitest';
import { appLinkUrl, parseAppLink, parseAppLoginFragment } from './app-link';

describe('app links', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds the app links', () => {
    expect(appLinkUrl({ code: 'abc_DEF-123' })).toBe('com.ikrive.app://oidc?code=abc_DEF-123');
    expect(appLinkUrl({ error: 'account_not_linked' })).toBe(
      'com.ikrive.app://oidc?error=account_not_linked',
    );
  });

  it('parses a code or an error link', () => {
    expect(parseAppLink('com.ikrive.app://oidc?code=abc_DEF-123')).toEqual({ code: 'abc_DEF-123' });
    expect(parseAppLink('com.ikrive.app://oidc/?code=abc')).toEqual({ code: 'abc' });
    expect(parseAppLink(`com.ikrive.app://oidc?code=${'a'.repeat(256)}`)).toEqual({ code: 'a'.repeat(256) });
    expect(parseAppLink('com.ikrive.app://oidc?error=access_denied')).toEqual({ error: 'access_denied' });
    expect(parseAppLink('com.ikrive.app://oidc?error=whatever')).toEqual({ error: 'provider_error' });
  });

  it.each([
    ['another scheme', 'https://oidc?code=abc'],
    ['another host', 'com.ikrive.app://other?code=abc'],
    ['a longer host', 'com.ikrive.app://oidcx?code=abc'],
    ['a host after the prefix', 'com.ikrive.app://oidc.evil.com?code=abc'],
    ['an uppercase scheme', 'COM.IKRIVE.APP://oidc?code=abc'],
    ['an uppercase host', 'com.ikrive.app://OIDC?code=abc'],
    ['a single slash', 'com.ikrive.app:/oidc?code=abc'],
    ['a port and a slash', 'com.ikrive.app://oidc:80/?code=abc'],
    ['two slashes before the query', 'com.ikrive.app://oidc//?code=abc'],
    ['leading spaces', ' com.ikrive.app://oidc?code=abc'],
    ['a port', 'com.ikrive.app://oidc:80?code=abc'],
    ['credentials', 'com.ikrive.app://user@oidc?code=abc'],
    ['a path', 'com.ikrive.app://oidc/login?code=abc'],
    ['a fragment', 'com.ikrive.app://oidc?code=abc#x'],
    ['an empty fragment', 'com.ikrive.app://oidc?code=abc#'],
    ['code and error', 'com.ikrive.app://oidc?code=abc&error=access_denied'],
    ['two codes', 'com.ikrive.app://oidc?code=abc&code=def'],
    ['an empty code', 'com.ikrive.app://oidc?code='],
    ['a code outside base64url', 'com.ikrive.app://oidc?code=ab%2Bc'],
    ['a code too long', `com.ikrive.app://oidc?code=${'a'.repeat(257)}`],
    ['another parameter', 'com.ikrive.app://oidc?foo=1'],
    ['no parameter', 'com.ikrive.app://oidc'],
    ['no parameter with a slash', 'com.ikrive.app://oidc/'],
    ['an empty query', 'com.ikrive.app://oidc?'],
    ['an invalid URL', 'not a url'],
  ])('rejects other links: %s', (_case, url) => {
    expect(parseAppLink(url)).toBeNull();
  });

  it('does not rely on the URL parser of the WebView', () => {
    // An old WebView parses `com.ikrive.app://oidc` with an empty host; here `URL` is not even there.
    vi.stubGlobal(
      'URL',
      class {
        constructor() {
          throw new TypeError('URL is not available');
        }
      },
    );

    expect(parseAppLink('com.ikrive.app://oidc?code=abc_DEF-123')).toEqual({ code: 'abc_DEF-123' });
    expect(parseAppLink('com.ikrive.app://oidc/?error=access_denied')).toEqual({ error: 'access_denied' });
    expect(parseAppLink('com.ikrive.app://oidcx?code=abc')).toBeNull();
    expect(parseAppLink('com.ikrive.app://oidc:80?code=abc')).toBeNull();
    expect(parseAppLink('com.ikrive.app://user@oidc?code=abc')).toBeNull();
  });

  it('parses the app-login fragment', () => {
    expect(parseAppLoginFragment('#code=abc_DEF-123')).toEqual({ code: 'abc_DEF-123' });
    expect(parseAppLoginFragment('code=abc')).toEqual({ code: 'abc' });
    expect(parseAppLoginFragment('#error=email_missing')).toEqual({ error: 'email_missing' });
    expect(parseAppLoginFragment('#error=<b>hola</b>')).toEqual({ error: 'provider_error' });
    expect(parseAppLoginFragment('')).toBeNull();
    expect(parseAppLoginFragment('#')).toBeNull();
    expect(parseAppLoginFragment('#code=')).toBeNull();
    expect(parseAppLoginFragment('#foo=1')).toBeNull();
    expect(parseAppLoginFragment('#code=a&code=b')).toBeNull();
    expect(parseAppLoginFragment('#garbage%%')).toBeNull();
  });
});
