import { test } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { initializeApp, getApps } from 'firebase-admin/app';
import { buildApp, AUTH } from './helper.js';
import photoRoutes from '../src/routes/photos.js';
import { photoUrl, savePhoto, defaultGetBucket } from '../src/services/photos.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
const ODD_REF = 'DR-XY24987 (For Export Only)';
const OLD_PATH = 'medicine-photos/old.jpg';
const YEAR_LONG = 'public, max-age=31536000, immutable';

// One ordered log of what happened, across the database and storage, because the order is what
// keeps a row from ever pointing at a missing object.
function world({
  registered = true, oldPath = null, upsertFails = false, saveFails = false, deleteFails = false, removedPath = OLD_PATH, listRows = [],
} = {}) {
  const log = [];
  const query = async (text, params) => {
    if (/FROM medguard\.product_registrations/.test(text) && /kind IN/.test(text) && !/product_photos/.test(text)) {
      log.push({ op: 'registered', params });
      return { rows: registered ? [{ ok: 1 }] : [], rowCount: registered ? 1 : 0 };
    }
    if (/INSERT INTO medguard\.product_photos/.test(text)) {
      log.push({ op: 'upsert', params });
      if (upsertFails) throw new Error('database down');
      return {
        rows: [{ ref: params[0], credit: params[2], uploaded_at: new Date('2026-11-05T00:00:00Z'), old_path: oldPath }],
        rowCount: 1,
      };
    }
    if (/DELETE FROM medguard\.product_photos/.test(text)) {
      log.push({ op: 'remove', params });
      return { rows: removedPath ? [{ object_path: removedPath }] : [], rowCount: removedPath ? 1 : 0 };
    }
    if (/FROM medguard\.product_photos/.test(text)) {
      log.push({ op: 'list', text });
      return { rows: listRows, rowCount: listRows.length };
    }
    return { rows: [], rowCount: 0 };
  };
  const bucket = {
    file: (path) => ({
      save: async (data, options) => {
        log.push({ op: 'save', path, data, options });
        if (saveFails) throw new Error('storage down');
      },
      delete: async () => {
        log.push({ op: 'delete', path });
        if (deleteFails) throw new Error('storage down');
      },
    }),
  };
  const ops = () => log.map((e) => e.op);
  return { log, ops, query, bucket };
}

function appFor(w, { role = 'patient', admin = true, bucketName = 'test-bucket' } = {}) {
  return buildApp(w.query, {}, role, 'password', {
    admin, photos: { bucketName, getBucket: async () => w.bucket },
  });
}

const post = (app, payload, headers = AUTH) => app.inject({ method: 'POST', url: '/api/admin/photos', headers, payload });
const goodBody = { ref: 'DR-XY1', credit: 'Photo: MedGuard', image: JPEG };

test('photoUrl escapes the slash', () => assert.equal(
  photoUrl('b', 'medicine-photos/a.jpg'),
  'https://firebasestorage.googleapis.com/v0/b/b/o/medicine-photos%2Fa.jpg?alt=media',
));

test('the public list gives ref, url and credit, and never who uploaded it', async () => {
  const w = world({ listRows: [{ ref: 'DR-XY1', object_path: 'medicine-photos/a.jpg', credit: 'Photo: MedGuard', uploaded_by: 'admin-uid' }] });
  const res = await appFor(w).inject({ url: '/api/public/photos' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.payload).data, [{
    ref: 'DR-XY1',
    url: 'https://firebasestorage.googleapis.com/v0/b/test-bucket/o/medicine-photos%2Fa.jpg?alt=media',
    credit: 'Photo: MedGuard',
  }]);
  assert.equal(res.payload.includes('admin-uid'), false);
  assert.equal(res.payload.includes('object_path'), false);
});

test("the administrator's list says which box each photo is, and keeps one whose registration has gone", async () => {
  const uploaded = new Date('2026-11-05T00:00:00Z');
  const w = world({
    listRows: [
      { ref: 'DR-XY1', object_path: 'medicine-photos/a.jpg', credit: 'Photo: MedGuard', uploaded_by: 'admin-uid', uploaded_at: uploaded, brand: 'Biogesic', product_id: 7, presentation: '500 mg Tablet' },
      { ref: 'DR-GONE', object_path: 'medicine-photos/b.jpg', credit: 'Photo: MedGuard', uploaded_by: 'admin-uid', uploaded_at: uploaded, brand: null, product_id: null, presentation: null },
    ],
  });
  const res = await appFor(w).inject({ url: '/api/admin/photos', headers: AUTH });
  assert.equal(res.statusCode, 200);
  const [first, gone] = JSON.parse(res.payload).data;
  assert.deepEqual(first, {
    ref: 'DR-XY1',
    url: 'https://firebasestorage.googleapis.com/v0/b/test-bucket/o/medicine-photos%2Fa.jpg?alt=media',
    credit: 'Photo: MedGuard',
    uploadedAt: uploaded.toISOString(),
    brand: 'Biogesic',
    productId: 7,
    presentation: '500 mg Tablet',
  });
  assert.equal(gone.brand, null);
  assert.equal(gone.productId, null);
  const { text } = w.log.find((e) => e.op === 'list');
  assert.match(text, /LEFT JOIN medguard\.product_registrations/);
  assert.match(text, /ORDER BY [^\n]*uploaded_at DESC/);
});

test('with no bucket set, the lists are empty and a write answers 501', async () => {
  const w = world({ listRows: [{ ref: 'DR-XY1', object_path: 'medicine-photos/a.jpg', credit: 'x' }] });
  const app = appFor(w, { bucketName: null });
  assert.deepEqual(JSON.parse((await app.inject({ url: '/api/public/photos' })).payload).data, []);
  assert.deepEqual(JSON.parse((await app.inject({ url: '/api/admin/photos', headers: AUTH })).payload).data, []);
  assert.equal((await post(app, goodBody)).statusCode, 501);
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/admin/photos?ref=DR-XY1', headers: AUTH })).statusCode, 501);
  assert.deepEqual(w.ops(), []);
});

test('a write needs the administrator', async () => {
  const w = world();
  const professional = appFor(w, { role: 'pharmacist', admin: false });
  for (const [method, url, payload] of [
    ['POST', '/api/admin/photos', goodBody],
    ['DELETE', '/api/admin/photos?ref=DR-XY1', undefined],
  ]) {
    assert.equal((await professional.inject({ method, url, payload })).statusCode, 401, `${method} with no token`);
    assert.equal((await professional.inject({ method, url, payload, headers: AUTH })).statusCode, 403, `${method} as a professional`);
  }
  assert.deepEqual(w.ops(), []);
});

test('a stranger is refused before their body is read', async () => {
  const app = appFor(world(), { role: 'pharmacist', admin: false });
  const huge = { ...goodBody, image: 'x'.repeat(3145729) };
  assert.equal((await post(app, huge, {})).statusCode, 401);
  assert.equal((await post(app, huge)).statusCode, 403);
  assert.equal((await post(app, {})).statusCode, 403);
});

// The limiter's hook runs after a route's own onRequest hooks, so a refusal there is never counted.
test('a refused write still counts against the rate limit', async () => {
  const app = Fastify();
  await app.register(rateLimit, { max: 2, timeWindow: '1 minute' });
  app.decorate('pg', { query: async () => ({ rows: [] }) });
  app.decorate('authenticateAdmin', async (request, reply) => reply.code(403).send({ success: false, error: 'No.' }));
  app.register(photoRoutes, { bucketName: 'test-bucket', getBucket: async () => ({}) });
  const codes = [];
  for (let i = 0; i < 3; i += 1) codes.push((await post(app, goodBody, {})).statusCode);
  assert.deepEqual(codes, [403, 403, 429]);
});

test('what is not a JPEG is refused', async () => {
  const w = world();
  const res = await post(appFor(w), { ...goodBody, image: Buffer.from('GIF89a').toString('base64') });
  assert.equal(res.statusCode, 400);
  assert.equal(w.ops().includes('save'), false);
});

test('an unknown or US registration is 404', async () => {
  const w = world({ registered: false });
  const res = await post(appFor(w), goodBody);
  assert.equal(res.statusCode, 404);
  assert.equal(w.ops().includes('save'), false);
  const { params } = w.log.find((e) => e.op === 'registered');
  assert.deepEqual(params, ['DR-XY1']);
});

test('a credit of spaces is refused', async () => {
  const w = world();
  const res = await post(appFor(w), { ...goodBody, credit: '     ' });
  assert.equal(res.statusCode, 400);
  assert.ok(JSON.parse(res.payload).fields.credit);
  assert.deepEqual(w.ops(), []);
});

test('a body over the limit is refused', async () => {
  const w = world();
  const res = await post(appFor(w), { ...goodBody, image: 'x'.repeat(3145729) });
  assert.equal(res.statusCode, 413);
  assert.deepEqual(w.ops(), []);
});

test('a new photo is stored under a fresh name, as a year-long immutable JPEG', async () => {
  const w = world();
  const res = await post(appFor(w), goodBody);
  assert.equal(res.statusCode, 200);
  const saved = w.log.find((e) => e.op === 'save');
  assert.match(saved.path, /^medicine-photos\/[0-9a-f-]{36}\.jpg$/);
  assert.deepEqual(saved.data, Buffer.from(JPEG, 'base64'));
  assert.equal(saved.options.contentType, 'image/jpeg');
  assert.equal(saved.options.resumable, false);
  assert.equal(saved.options.metadata.cacheControl, YEAR_LONG);
  const { data } = JSON.parse(res.payload);
  assert.equal(data.ref, 'DR-XY1');
  assert.equal(data.credit, 'Photo: MedGuard');
  assert.equal(data.url, photoUrl('test-bucket', saved.path));
  assert.equal(data.uploadedAt, '2026-11-05T00:00:00.000Z');
  const upsert = w.log.find((e) => e.op === 'upsert');
  assert.deepEqual(upsert.params, ['DR-XY1', saved.path, 'Photo: MedGuard', 'test-uid']);
});

test('a replacement deletes the old object only after the row points at the new one', async () => {
  const w = world({ oldPath: OLD_PATH });
  assert.equal((await post(appFor(w), goodBody)).statusCode, 200);
  assert.deepEqual(w.ops(), ['registered', 'save', 'upsert', 'delete']);
  assert.equal(w.log.at(-1).path, OLD_PATH);
});

test("if the row can't be written, the new object goes and the old one stays", async () => {
  const w = world({ oldPath: OLD_PATH, upsertFails: true });
  const res = await post(appFor(w), goodBody);
  assert.equal(res.statusCode, 500);
  const saved = w.log.find((e) => e.op === 'save');
  const deleted = w.log.filter((e) => e.op === 'delete').map((e) => e.path);
  assert.deepEqual(deleted, [saved.path]);
});

test("if the old object can't be deleted, the replacement still succeeds", async () => {
  const w = world({ oldPath: OLD_PATH, deleteFails: true });
  assert.equal((await post(appFor(w), goodBody)).statusCode, 200);

  const warnings = [];
  const row = await savePhoto({ query: w.query }, w.bucket, {
    ref: 'DR-XY1', credit: 'Photo: MedGuard', image: Buffer.from(JPEG, 'base64'), adminUid: 'uid', log: { warn: (...a) => warnings.push(a) },
  });
  assert.equal(row.ref, 'DR-XY1');
  assert.equal(warnings.length, 1);
});

test('if storage refuses, no row is written', async () => {
  const w = world({ saveFails: true });
  const res = await post(appFor(w), goodBody);
  assert.equal(res.statusCode, 502);
  assert.equal(JSON.parse(res.payload).error, 'The photo could not be stored. Try again.');
  assert.equal(w.ops().includes('upsert'), false);
});

test('removing deletes the row, then the object', async () => {
  const w = world();
  const res = await appFor(w).inject({ method: 'DELETE', url: '/api/admin/photos?ref=DR-XY1', headers: AUTH });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.payload), { success: true });
  assert.deepEqual(w.ops(), ['remove', 'delete']);
  assert.equal(w.log[1].path, OLD_PATH);

  const none = world({ removedPath: null });
  const missing = await appFor(none).inject({ method: 'DELETE', url: '/api/admin/photos?ref=DR-NONE', headers: AUTH });
  assert.equal(missing.statusCode, 404);
  assert.deepEqual(none.ops(), ['remove']);
});

test('a registration number with spaces and brackets survives the query string', async () => {
  const w = world();
  const res = await appFor(w).inject({
    method: 'DELETE', url: '/api/admin/photos?ref=DR-XY24987%20(For%20Export%20Only)', headers: AUTH,
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(w.log[0].params, [ODD_REF]);

  const saving = world();
  assert.equal((await post(appFor(saving), { ...goodBody, ref: ODD_REF })).statusCode, 200);
  assert.equal(saving.log.find((e) => e.op === 'upsert').params[0], ODD_REF);
});

// test/auth.test.js does this for the sign-in path: the next SDK change fails here, not on the
// administrator's first upload. It needs no network and no credentials.
test('the real SDK hands back the named bucket', async () => {
  if (!getApps().length) initializeApp({ projectId: 'medguard-test' });
  const bucket = await defaultGetBucket('test-bucket');
  assert.equal(bucket.name, 'test-bucket');
  assert.equal(typeof bucket.file('medicine-photos/a.jpg').save, 'function');
});
