import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { FuelEnergy, FuelType } from '@ikrive/shared';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { fuelLogs, vehicles } from '../src/db/schema';
import { isSupportedPhoto } from '../src/lib/images';
import { createTestApp, incompleteMultipart, signUp } from './helpers';

type TestApp = Awaited<ReturnType<typeof createTestApp>>['app'];

const leon = { make: 'Seat', model: 'León', version: 'FR 1.5 TSI', year: 2019, plate: '5432 mvr' };

async function createVehicle(app: TestApp, cookie: string, payload: Record<string, unknown> = leon) {
  const response = await app.inject({ method: 'POST', url: '/api/vehicles', headers: { cookie }, payload });
  expect(response.statusCode).toBe(201);
  return response.json();
}

function multipart(file: Buffer, filename = 'photo.png', mimetype = 'image/png') {
  const boundary = '----ikrive-test-boundary';
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mimetype}\r\n\r\n`,
    ),
    file,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

const png = () =>
  sharp({ create: { width: 64, height: 32, channels: 3, background: '#c5e8e0' } })
    .png()
    .toBuffer();

describe('vehicles', () => {
  it('rejects unauthenticated requests', async () => {
    const { app } = await createTestApp();
    expect((await app.inject({ method: 'GET', url: '/api/vehicles' })).statusCode).toBe(401);
  });

  it('creates, reads, updates and deletes a vehicle', async () => {
    const { app } = await createTestApp();
    const { cookie } = await signUp(app);

    const created = await createVehicle(app, cookie, { ...leon, currentOdometer: 132_480, notes: '  ' });
    expect(created).toMatchObject({
      make: 'Seat',
      plate: '5432 MVR',
      type: 'car',
      fuelType: 'gasoline',
      notes: null,
      status: 'active',
      photoUrl: null,
      odometer: { value: 132_480 },
    });

    const list = await app.inject({ method: 'GET', url: '/api/vehicles', headers: { cookie } });
    expect(list.json()).toHaveLength(1);

    const updated = await app.inject({
      method: 'PATCH',
      url: `/api/vehicles/${created.id}`,
      headers: { cookie },
      payload: { name: 'El León', fuelType: 'diesel' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ name: 'El León', fuelType: 'diesel', make: 'Seat' });

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/vehicles/${created.id}`,
      headers: { cookie },
    });
    expect(deleted.statusCode).toBe(204);
    const gone = await app.inject({ method: 'GET', url: `/api/vehicles/${created.id}`, headers: { cookie } });
    expect(gone.statusCode).toBe(404);
  });

  it('validates the payload', async () => {
    const { app } = await createTestApp();
    const { cookie } = await signUp(app);
    const response = await app.inject({
      method: 'POST',
      url: '/api/vehicles',
      headers: { cookie },
      payload: { model: 'León', year: 1500 },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().errors.map((e: { path: string }) => e.path)).toEqual(
      expect.arrayContaining(['make', 'year']),
    );
  });

  it('archives and marks vehicles as sold, filtering the list by status', async () => {
    const { app } = await createTestApp();
    const { cookie } = await signUp(app);
    const archived = await createVehicle(app, cookie);
    const sold = await createVehicle(app, cookie, { make: 'Honda', model: 'CB500F', type: 'motorcycle' });
    await createVehicle(app, cookie, { make: 'Renault', model: 'Zoe', fuelType: 'electric' });

    const patch = (id: string, payload: object) =>
      app.inject({ method: 'PATCH', url: `/api/vehicles/${id}`, headers: { cookie }, payload });
    expect((await patch(archived.id, { archived: true })).json()).toMatchObject({ status: 'archived' });
    expect((await patch(sold.id, { soldAt: '2025-03-01' })).json()).toMatchObject({ status: 'sold' });

    const list = async (status: string) =>
      (await app.inject({ method: 'GET', url: `/api/vehicles?status=${status}`, headers: { cookie } }))
        .json()
        .map((v: { make: string }) => v.make);
    expect(await list('active')).toEqual(['Renault']);
    expect(await list('archived')).toEqual(['Seat']);
    expect(await list('sold')).toEqual(['Honda']);
    expect(await list('all')).toHaveLength(3);

    expect((await patch(archived.id, { archived: false })).json()).toMatchObject({
      status: 'active',
      archivedAt: null,
    });
  });

  it('keeps the odometer monotonic', async () => {
    const { app } = await createTestApp();
    const { cookie } = await signUp(app);
    const vehicle = await createVehicle(app, cookie);
    const url = `/api/vehicles/${vehicle.id}/odometer`;
    const add = (date: string, value: number) =>
      app.inject({ method: 'POST', url, headers: { cookie }, payload: { date, value } });

    expect((await add('2024-01-10', 10_000)).statusCode).toBe(201);
    const second = await add('2024-06-10', 15_000);
    expect(second.statusCode).toBe(201);
    expect((await add('2024-03-01', 12_000)).statusCode).toBe(201);

    const backwards = await add('2024-07-01', 14_000);
    expect(backwards.statusCode).toBe(409);
    expect(backwards.json().detail).toContain('15000');
    expect((await add('2024-02-01', 13_000)).statusCode).toBe(409);
    expect((await add('2999-01-01', 99_000)).statusCode).toBe(400);

    const readings = await app.inject({ method: 'GET', url, headers: { cookie } });
    expect(readings.json().map((r: { value: number }) => r.value)).toEqual([15_000, 12_000, 10_000]);

    const current = await app.inject({
      method: 'GET',
      url: `/api/vehicles/${vehicle.id}`,
      headers: { cookie },
    });
    expect(current.json().odometer).toEqual({ value: 15_000, date: '2024-06-10' });

    const removed = await app.inject({
      method: 'DELETE',
      url: `${url}/${second.json().id}`,
      headers: { cookie },
    });
    expect(removed.statusCode).toBe(204);
    expect((await add('2024-07-01', 14_000)).statusCode).toBe(201);
  });

  it('refuses to delete readings owned by a record', async () => {
    const { app } = await createTestApp();
    const { cookie } = await signUp(app);
    const vehicle = await createVehicle(app, cookie);
    const base = `/api/vehicles/${vehicle.id}`;
    const record = await app.inject({
      method: 'POST',
      url: `${base}/maintenance`,
      headers: { cookie },
      payload: { date: '2024-05-10', odometer: 45_000, category: 'oil_change', title: 'Aceite' },
    });
    expect(record.statusCode).toBe(201);
    const readings = async () =>
      (await app.inject({ method: 'GET', url: `${base}/odometer`, headers: { cookie } })).json();
    const [reading] = await readings();
    expect(reading).toMatchObject({ value: 45_000, source: 'maintenance' });

    const removed = await app.inject({
      method: 'DELETE',
      url: `${base}/odometer/${reading.id}`,
      headers: { cookie },
    });
    expect(removed.statusCode).toBe(409);
    expect(removed.headers['content-type']).toContain('application/problem+json');
    expect(await readings()).toEqual([reading]);
  });

  it('stores the photo as WebP and removes the file with the vehicle', async () => {
    const { app, dataDir } = await createTestApp();
    const { cookie } = await signUp(app);
    const vehicle = await createVehicle(app, cookie);
    const photoDir = join(dataDir, 'uploads', 'vehicles');

    const upload = (file: Buffer) => {
      const { payload, headers } = multipart(file);
      return app.inject({
        method: 'PUT',
        url: `/api/vehicles/${vehicle.id}/photo`,
        payload,
        headers: { ...headers, cookie },
      });
    };

    expect((await upload(Buffer.from('not an image'))).statusCode).toBe(400);
    const uploaded = await upload(await png());
    expect(uploaded.statusCode).toBe(200);
    const { photoUrl } = uploaded.json();
    expect(photoUrl).toMatch(new RegExp(`^/api/vehicles/${vehicle.id}/photo\\?v=`));

    const photo = await app.inject({ method: 'GET', url: photoUrl, headers: { cookie } });
    expect(photo.statusCode).toBe(200);
    expect(photo.headers['content-type']).toBe('image/webp');
    expect((await sharp(photo.rawPayload).metadata()).format).toBe('webp');
    expect(readdirSync(photoDir)).toHaveLength(1);

    await app.inject({ method: 'DELETE', url: `/api/vehicles/${vehicle.id}`, headers: { cookie } });
    expect(existsSync(photoDir) ? readdirSync(photoDir) : []).toHaveLength(0);
  });

  it('accepts an AVIF photo and rejects a HEIC one with 400', async () => {
    const { app } = await createTestApp();
    const { cookie } = await signUp(app);
    const vehicle = await createVehicle(app, cookie);
    const upload = (file: Buffer, filename: string, mimetype: string) => {
      const { payload, headers } = multipart(file, filename, mimetype);
      return app.inject({
        method: 'PUT',
        url: `/api/vehicles/${vehicle.id}/photo`,
        payload,
        headers: { ...headers, cookie },
      });
    };
    const avif = await sharp({ create: { width: 64, height: 32, channels: 3, background: '#c5e8e0' } })
      .avif()
      .toBuffer();
    expect(await sharp(avif).metadata()).toMatchObject({ format: 'heif', compression: 'av1' });

    const uploaded = await upload(avif, 'photo.avif', 'image/avif');
    expect(uploaded.statusCode).toBe(200);
    const photo = await app.inject({ method: 'GET', url: uploaded.json().photoUrl, headers: { cookie } });
    expect(photo.headers['content-type']).toBe('image/webp');
    expect(await sharp(photo.rawPayload).metadata()).toMatchObject({ format: 'webp', width: 64, height: 32 });

    // The bundled sharp cannot encode HEVC, so the HEIC is the AVIF relabelled as HEIC: same rejection path.
    const heic = Buffer.from(
      avif.toString('latin1').replaceAll('avif', 'heic').replaceAll('av01', 'hvc1'),
      'latin1',
    );
    const rejected = await upload(heic, 'photo.heic', 'image/heic');
    expect(rejected.statusCode).toBe(400);
    expect(rejected.json().detail).toBe(
      'The file is not a supported image (JPEG, PNG, WebP, AVIF, GIF or TIFF)',
    );
    expect(
      (await app.inject({ method: 'GET', url: `/api/vehicles/${vehicle.id}`, headers: { cookie } })).json(),
    ).toMatchObject({ photoUrl: uploaded.json().photoUrl });
  });

  it('accepts HEIF only when it is AVIF (av1)', () => {
    expect(isSupportedPhoto({ format: 'heif', compression: 'av1' })).toBe(true);
    expect(isSupportedPhoto({ format: 'heif', compression: 'hevc' })).toBe(false);
    expect(isSupportedPhoto({ format: 'heif', compression: undefined })).toBe(false);
    for (const format of ['jpeg', 'png', 'webp', 'gif', 'tiff'] as const) {
      expect(isSupportedPhoto({ format, compression: undefined })).toBe(true);
    }
    for (const format of ['svg', 'pdf', 'raw', undefined] as const) {
      expect(isSupportedPhoto({ format, compression: undefined })).toBe(false);
    }
  });

  it('rejects a photo upload that never completes', async () => {
    const { app, dataDir } = await createTestApp();
    const { cookie } = await signUp(app);
    const vehicle = await createVehicle(app, cookie);
    const photoDir = join(dataDir, 'uploads', 'vehicles');
    const send = async (payload: Buffer | NodeJS.ReadableStream, length?: number) => {
      const response = await app.inject({
        method: 'PUT',
        url: `/api/vehicles/${vehicle.id}/photo`,
        headers: {
          cookie,
          ...multipart(Buffer.alloc(0)).headers,
          ...(length === undefined ? {} : { 'content-length': String(length) }),
        },
        payload,
      });
      expect(response.statusCode).toBe(400);
      expect(response.headers['content-type']).toContain('application/problem+json');
      expect(response.json().detail).toBe('The upload ended before the file was complete');
    };

    const small = await png();
    const big = Buffer.concat([small, Buffer.alloc(64 * 1024)]);
    for (const data of [small, big]) await send(incompleteMultipart(multipart(data).payload).whole);
    const { whole, chunked } = incompleteMultipart(multipart(big).payload);
    await send(chunked(), whole.length);

    const current = await app.inject({
      method: 'GET',
      url: `/api/vehicles/${vehicle.id}`,
      headers: { cookie },
    });
    expect(current.json().photoUrl).toBeNull();
    expect(existsSync(photoDir) ? readdirSync(photoDir) : []).toHaveLength(0);
  });

  it("does not let a user access another user's vehicles", async () => {
    const { app } = await createTestApp();
    const owner = await signUp(app, 'owner@example.com');
    const intruder = await signUp(app, 'intruder@example.com');
    const vehicle = await createVehicle(app, owner.cookie, { ...leon, currentOdometer: 1_000 });
    const readingId = (
      await app.inject({
        method: 'GET',
        url: `/api/vehicles/${vehicle.id}/odometer`,
        headers: { cookie: owner.cookie },
      })
    ).json()[0].id;

    const asIntruder = { cookie: intruder.cookie };
    const list = await app.inject({ method: 'GET', url: '/api/vehicles?status=all', headers: asIntruder });
    expect(list.json()).toEqual([]);

    const base = `/api/vehicles/${vehicle.id}`;
    const photo = multipart(await png());
    const attempts = [
      { method: 'GET', url: base },
      { method: 'PATCH', url: base, payload: { make: 'Hacked' } },
      { method: 'DELETE', url: base },
      { method: 'GET', url: `${base}/photo` },
      { method: 'DELETE', url: `${base}/photo` },
      { method: 'PUT', url: `${base}/photo`, payload: photo.payload, headers: photo.headers },
      { method: 'GET', url: `${base}/odometer` },
      { method: 'POST', url: `${base}/odometer`, payload: { date: '2024-01-01', value: 2_000 } },
      { method: 'DELETE', url: `${base}/odometer/${readingId}` },
    ] as const;
    for (const attempt of attempts) {
      const headers = { ...('headers' in attempt ? attempt.headers : {}), ...asIntruder };
      const response = await app.inject({ ...attempt, headers });
      expect(response.statusCode, `${attempt.method} ${attempt.url}`).toBe(404);
    }

    const intact = await app.inject({ method: 'GET', url: base, headers: { cookie: owner.cookie } });
    expect(intact.json()).toMatchObject({ make: 'Seat', odometer: { value: 1_000 } });
  });
});

describe('fuel type change with fuel logs', () => {
  /** A vehicle with one log per energy, and how to change it and read what is stored. */
  async function setup(fuelType: FuelType, energies: FuelEnergy[]) {
    const { app, db } = await createTestApp();
    const { cookie } = await signUp(app);
    const vehicle = await createVehicle(app, cookie, { ...leon, fuelType });
    const url = `/api/vehicles/${vehicle.id}`;
    for (const [index, energy] of energies.entries()) {
      const response = await app.inject({
        method: 'POST',
        url: `${url}/fuel-logs`,
        headers: { cookie },
        payload: {
          date: `2025-01-0${index + 1}`,
          odometer: 1_000 + index,
          energy,
          quantity: 40.5,
          totalPrice: 60,
          pricePerUnit: 1.499,
        },
      });
      expect(response.statusCode, response.body).toBe(201);
    }
    return {
      patch: (payload: Record<string, unknown>) =>
        app.inject({ method: 'PATCH', url, headers: { cookie }, payload }),
      logs: () => db.select().from(fuelLogs).where(eq(fuelLogs.vehicleId, vehicle.id)).all(),
      vehicle: () => db.select().from(vehicles).where(eq(vehicles.id, vehicle.id)).get(),
    };
  }

  it.each<[FuelType, FuelType, FuelEnergy[]]>([
    ['gasoline', 'diesel', ['fuel', 'fuel']],
    ['electric', 'plugin_hybrid', ['electricity', 'electricity']],
    ['gasoline', 'plugin_hybrid', ['fuel']],
    ['plugin_hybrid', 'gasoline', ['fuel', 'fuel']],
    ['plugin_hybrid', 'electric', ['electricity']],
    ['plugin_hybrid', 'electric', []],
  ])('keeps the logs when the new type admits them: %s to %s with %j', async (from, to, energies) => {
    const { patch, logs } = await setup(from, energies);
    const before = logs();
    expect(before.map((log) => log.energy)).toEqual(energies);

    const response = await patch({ fuelType: to });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().fuelType).toBe(to);
    expect(logs()).toEqual(before);
  });

  it('relabels the logs between types with one energy', async () => {
    const { patch, logs, vehicle } = await setup('gasoline', ['fuel', 'fuel']);
    const before = logs();
    const relabelled = (energy: FuelEnergy) =>
      before.map((log) => ({ ...log, energy, updatedAt: expect.any(Date) }));

    const electric = await patch({ fuelType: 'electric', model: 'Born' });

    expect(electric.statusCode, electric.body).toBe(200);
    expect(vehicle()).toMatchObject({ fuelType: 'electric', model: 'Born' });
    expect(logs()).toEqual(relabelled('electricity'));

    expect((await patch({ fuelType: 'gasoline' })).statusCode).toBe(200);
    expect(vehicle()).toMatchObject({ fuelType: 'gasoline', model: 'Born' });
    expect(logs()).toEqual(relabelled('fuel'));
  });

  it.each<[FuelType, FuelEnergy[]]>([
    ['gasoline', ['fuel', 'electricity']],
    ['gasoline', ['electricity']],
    ['electric', ['fuel', 'electricity']],
  ])(
    'rejects leaving plug-in hybrid with logs the new type does not admit: to %s with %j',
    async (to, energies) => {
      const { patch, logs, vehicle } = await setup('plugin_hybrid', energies);
      const before = { logs: logs(), vehicle: vehicle() };

      const response = await patch({ fuelType: to, model: 'Otro', archived: true });

      expect(response.statusCode, response.body).toBe(400);
      expect(response.headers['content-type']).toContain('application/problem+json');
      expect(response.json()).toMatchObject({
        title: 'Validation failed',
        errors: [{ path: 'fuelType', message: expect.any(String) }],
      });
      expect({ logs: logs(), vehicle: vehicle() }).toEqual(before);

      // The rest of the vehicle can still be edited, also sending its current type.
      expect((await patch({ fuelType: 'plugin_hybrid', model: 'Otro' })).statusCode).toBe(200);
      expect(logs()).toEqual(before.logs);
    },
  );
});
