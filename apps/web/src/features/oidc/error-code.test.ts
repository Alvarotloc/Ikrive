import { OIDC_ERROR_CODES } from '@ikrive/shared';
import { describe, expect, it } from 'vitest';
import { exchangeErrorCode, toOidcErrorCode } from './error-code';

describe('OIDC error codes', () => {
  it('keeps a known code and maps anything else to provider_error', () => {
    for (const code of OIDC_ERROR_CODES) expect(toOidcErrorCode(code)).toBe(code);
    for (const value of ['', 'nope', '<script>', undefined, null, 1, ['access_denied']]) {
      expect(toOidcErrorCode(value)).toBe('provider_error');
    }
  });

  it('maps exchange failures', () => {
    expect(exchangeErrorCode({ status: 403 })).toBe('account_disabled');
    expect(exchangeErrorCode({ status: 400, code: 'INVALID_CODE' })).toBe('flow_expired');
    expect(exchangeErrorCode({ status: 400 })).toBe('provider_error');
    expect(exchangeErrorCode({ status: 429 })).toBe('provider_error');
    expect(exchangeErrorCode({ status: 403, code: 'INVALID_ORIGIN' })).toBe('provider_error');
    expect(exchangeErrorCode({ status: 0 })).toBe('provider_error');
  });
});
