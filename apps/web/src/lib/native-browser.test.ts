import { afterEach, describe, expect, it, vi } from 'vitest';
import { openInBrowser } from './native-browser';

const plugin = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('@capacitor/browser', () => ({ Browser: plugin }));

afterEach(() => {
  plugin.open.mockReset();
});

describe('native browser', () => {
  it('opens the URL in the system browser', async () => {
    plugin.open.mockResolvedValueOnce(undefined);
    await openInBrowser('https://ikrive.example.com/api/auth/oidc/login?client=app');
    expect(plugin.open).toHaveBeenCalledExactlyOnceWith({
      url: 'https://ikrive.example.com/api/auth/oidc/login?client=app',
    });

    plugin.open.mockRejectedValueOnce(new Error('Plugin not implemented'));
    await expect(openInBrowser('https://ikrive.example.com')).rejects.toThrow('Plugin not implemented');
  });
});
