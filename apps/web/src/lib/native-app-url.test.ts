import { afterEach, describe, expect, it, vi } from 'vitest';
import { onAppUrl } from './native-app-url';

const plugin = vi.hoisted(() => ({ addListener: vi.fn(), getLaunchUrl: vi.fn() }));
vi.mock('@capacitor/app', () => ({ App: plugin }));

afterEach(() => {
  plugin.addListener.mockReset();
  plugin.getLaunchUrl.mockReset();
});

/** Captures the `appUrlOpen` callback; resolves its handle with `remove`. */
function captureListener() {
  const captured: { open?: (event: { url: string }) => void } = {};
  const remove = vi.fn(async () => {});
  plugin.addListener.mockImplementation(
    async (_event: string, callback: (event: { url: string }) => void) => {
      captured.open = callback;
      return { remove };
    },
  );
  return { captured, remove };
}

describe('native app URL', () => {
  it('forwards app URLs and the launch URL', async () => {
    const { captured } = captureListener();
    plugin.getLaunchUrl.mockResolvedValueOnce({ url: 'com.ikrive.app://oidc?code=launch' });
    const listener = vi.fn();

    await onAppUrl(listener);

    expect(plugin.addListener).toHaveBeenCalledWith('appUrlOpen', expect.any(Function));
    expect(listener).toHaveBeenCalledExactlyOnceWith('com.ikrive.app://oidc?code=launch');
    captured.open?.({ url: 'com.ikrive.app://oidc?code=open' });
    expect(listener).toHaveBeenLastCalledWith('com.ikrive.app://oidc?code=open');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('forwards nothing without a launch URL', async () => {
    captureListener();
    const listener = vi.fn();

    plugin.getLaunchUrl.mockResolvedValueOnce(undefined);
    await onAppUrl(listener);
    plugin.getLaunchUrl.mockResolvedValueOnce({ url: '' });
    await onAppUrl(listener);

    expect(listener).not.toHaveBeenCalled();
  });

  it('removes the listener', async () => {
    const { captured, remove } = captureListener();
    plugin.getLaunchUrl.mockResolvedValueOnce(undefined);

    const stop = await onAppUrl(vi.fn());
    expect(remove).not.toHaveBeenCalled();
    await stop();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(captured.open).toBeDefined();
  });

  it('removes the listener when the launch URL fails', async () => {
    const { remove } = captureListener();
    plugin.getLaunchUrl.mockRejectedValueOnce(new Error('Plugin not implemented'));

    await expect(onAppUrl(vi.fn())).rejects.toThrow('Plugin not implemented');
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
