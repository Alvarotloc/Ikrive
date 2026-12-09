import { describe, expect, it, vi } from 'vitest';
import { trackImports } from './module-imports';

const calendar = vi.hoisted(() => {
  const createDeviceEvent = vi.fn();
  return { createDeviceEvent, module: () => ({ createDeviceEvent }) };
});
vi.mock('@/lib/native-calendar', () => calendar.module());
const nativeCalendar = trackImports('@/lib/native-calendar', calendar.module);

// Both tests import the module: whichever runs second proves the flag and the module cache were reset.
describe('trackImports', () => {
  it('reports the module as not loaded until the test imports it', async () => {
    expect(nativeCalendar.loaded).toBe(false);

    const native = await import('@/lib/native-calendar');

    expect(nativeCalendar.loaded).toBe(true);
    expect(native.createDeviceEvent).toBe(calendar.createDeviceEvent);
  });

  it('forgets the import of an earlier test', async () => {
    expect(nativeCalendar.loaded).toBe(false);

    await import('@/lib/native-calendar');

    expect(nativeCalendar.loaded).toBe(true);
  });
});
