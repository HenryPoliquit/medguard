// Box photos sent by licensed professionals, and the administrator's review of them
// (docs/audit/2026-11-14-photo-contributions-plan.md). Storage is stubbed as test/photos.test.js
// stubs it: one ordered log across the database and the bucket, because the order is the point.
import { test } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { buildApp, AUTH } from './helper.js';
import config from '../src/config/index.js';
import submissionRoutes from '../src/routes/photoSubmissions.js';
import { canSendPhotos, rejectWaitingOf, ACCESS_ENDED_REASON } from '../src/services/photoSubmissions.js';
import { photoUrl, stripJpegMetadata } from '../src/services/photos.js';
import { NO_BUCKET_WORDS } from '../src/routes/photos.js';

const YEAR_LONG = 'public, max-age=31536000, immutable';
const PRIVATE = 'photo-submissions/11111111-2222-3333-4444-555555555555.jpg';
const OLD_PATH = 'medicine-photos/old.jpg';
const STORED = Buffer.from('the stored image');
const SENDER_WORDS = 'Sending photos needs an approved account with a PRC licence number.';

// A JPEG built by hand: the start marker, segments, then a scan copied as it is.
const segment = (marker, body) => {
  const data = Buffer.from(body);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(data.length + 2);
  return Buffer.concat([Buffer.from([0xff, marker]), length, data]);
};
const APP0 = segment(0xe0, 'JFIF\0\x01\x01\0\0\x01\0\x01\0\0');
const EXIF = segment(0xe1, 'Exif\0\0GPS 14.5995 N 120.9842 E');
const APP14 = segment(0xee, 'Adobe\0\x64\0\0\0\0\x01');
const DQT = segment(0xdb, Buffer.alloc(65, 1));
const COM = segment(0xfe, 'taken at the counter');
const SCAN = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0xff, 0x00, 0x34, 0xff, 0xd9]);
const jpeg = (...segments) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...segments, SCAN]);
const SENT = jpeg(APP0, EXIF, DQT, COM);

// As getPharmacistApplication reads it: decided_at is stamped only by the administrator's decision.
const APPROVED = { status: 'approved', licence_no: '0012345', decided_at: new Date('2026-11-10T00:00:00Z') };
// Approved with a licence nobody decided on: a work-email domain approved an application, or a row
// was approved before 2026-10-27, when decisions began to be dated, and not decided again.
const UNDECIDED = { ...APPROVED, decided_at: null };
const WAITING = { submission_id: '41', ref: 'DR-XY1', user_id: 7, object_path: PRIVATE, status: 'pending' };
const DATE = new Date('2026-11-14T00:00:00Z');

function world({
  application = APPROVED, registered = true, published = false, atLimit = false, alreadyWaiting = false,
  saveFails = false, submission = WAITING, oldPath = null, publishFails = false, copyFails = false,
  deleteFails = false, gone = false, mine = [], waiting = [], accountObjects = [], decided = null, pendingIds = [],
} = {}) {
  const log = [];
  const rows = (r) => ({ rows: r, rowCount: r.length });
  const query = async (text, params) => {
    if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(text)) {
      log.push({ op: text.toLowerCase() });
      return rows([]);
    }
    if (/FROM medguard\.pharmacists/.test(text) && !/photo_submissions/.test(text)) {
      log.push({ op: 'application', text, params });
      return rows(application ? [application] : []);
    }
    if (/AS registered/.test(text)) {
      log.push({ op: 'box', params });
      return rows([{ registered, published }]);
    }
    if (/INSERT INTO medguard\.photo_submissions/.test(text)) {
      log.push({ op: 'insert', text, params });
      if (alreadyWaiting) throw Object.assign(new Error('duplicate key'), { code: '23505', constraint: 'photo_submissions_one_waiting' });
      return rows(atLimit ? [] : [{ submission_id: '41' }]);
    }
    if (/DELETE FROM medguard\.photo_submissions/.test(text)) {
      log.push({ op: 'unsend', params });
      return rows([]);
    }
    if (/FOR UPDATE/.test(text)) {
      log.push({ op: 'lock', text, params });
      // A lock that names an owner finds only that owner's row.
      return rows(submission && (params[1] == null || params[1] === submission.user_id) ? [submission] : []);
    }
    if (/UPDATE medguard\.pharmacists/.test(text)) {
      log.push({ op: 'decision', params });
      return rows(decided ? [decided] : []);
    }
    if (/INSERT INTO medguard\.domain_blocks/.test(text)) {
      log.push({ op: 'block' });
      return rows([]);
    }
    if (/SELECT submission_id FROM medguard\.photo_submissions WHERE user_id/.test(text)) {
      log.push({ op: 'pending', text, params });
      return rows(pendingIds.map((id) => ({ submission_id: String(id) })));
    }
    if (/INSERT INTO medguard\.product_photos/.test(text)) {
      log.push({ op: 'publish', params });
      if (publishFails) throw new Error('database down');
      return rows([{ ref: params[0], credit: params[2], uploaded_at: DATE, old_path: oldPath }]);
    }
    if (/UPDATE medguard\.photo_submissions/.test(text)) {
      log.push({ op: 'decide', text, params });
      return rows([]);
    }
    if (/SELECT object_path FROM medguard\.photo_submissions WHERE user_id/.test(text)) {
      log.push({ op: 'objects', params });
      return rows(accountObjects.map((objectPath) => ({ object_path: objectPath })));
    }
    if (/SELECT object_path FROM medguard\.photo_submissions WHERE submission_id/.test(text)) {
      log.push({ op: 'image', params });
      return rows(submission ? [submission] : []);
    }
    if (/FROM medguard\.photo_submissions s/.test(text) && /s\.user_id = \$1/.test(text)) {
      log.push({ op: 'mine', text, params });
      return rows(mine);
    }
    if (/FROM medguard\.photo_submissions s/.test(text) && /status = 'pending'/.test(text)) {
      log.push({ op: 'waiting', text, params });
      return rows(waiting);
    }
    if (/DELETE FROM medguard\.app_users/.test(text)) {
      log.push({ op: 'account', params });
      return rows([{ user_id: 1 }]);
    }
    if (/(INSERT|UPDATE|DELETE)[\s\S]*product_photos/.test(text)) log.push({ op: 'product_photos write', text });
    return rows([]);
  };
  const bucket = {
    file: (path) => ({
      save: async (data, options) => {
        log.push({ op: 'save', path, data, options });
        if (saveFails) throw new Error('storage down');
      },
      copy: async (dest, options) => {
        log.push({ op: 'copy', path, dest, options });
        if (copyFails) throw new Error('storage down');
      },
      delete: async (options) => {
        log.push({ op: 'delete', path, options });
        if (deleteFails) throw new Error('storage down');
      },
      download: async () => {
        log.push({ op: 'download', path });
        if (gone) throw Object.assign(new Error('No such object'), { code: 404 });
        return [STORED];
      },
    }),
  };
  const pool = { connect: async () => ({ query, release() {} }) };
  const ops = () => log.map((e) => e.op);
  const paths = () => log.filter((e) => e.path).map((e) => e.dest ?? e.path);
  return { log, ops, paths, query, pool, bucket };
}

function appFor(w, { role = 'pharmacist', admin = false, bucketName = 'test-bucket', logger } = {}) {
  return buildApp(w.query, w.pool, role, 'password', { admin, logger, photos: { bucketName, getBucket: async () => w.bucket } });
}
const adminFor = (w, options) => appFor(w, { role: 'patient', admin: true, ...options });

const send = (app, payload, headers = AUTH) => app.inject({ method: 'POST', url: '/api/me/photo-submissions', headers, payload });
const goodBody = { ref: 'DR-XY1', image: SENT.toString('base64'), confirmed: true };
const decide = (app, id, decision, payload) => app.inject({
  method: 'POST', url: `/api/admin/photo-submissions/${id}/${decision}`, headers: AUTH, payload,
});
const words = (res) => JSON.parse(res.payload).error;

test('canSendPhotos', () => {
  const blocked = ['medguard.demo'];
  assert.equal(canSendPhotos(APPROVED, 'nurse@gmail.com', blocked), true);
  assert.equal(canSendPhotos({ ...APPROVED, status: 'pending' }, 'nurse@gmail.com', blocked), false);
  assert.equal(canSendPhotos({ ...APPROVED, status: 'rejected' }, 'nurse@gmail.com', blocked), false);
  assert.equal(canSendPhotos({ ...APPROVED, licence_no: null }, 'nurse@gmail.com', blocked), false, 'no licence');
  assert.equal(canSendPhotos({ ...APPROVED, licence_no: '   ' }, 'nurse@gmail.com', blocked), false);
  assert.equal(canSendPhotos({ ...APPROVED, via_domain: 'hospital.ph' }, 'nurse@hospital.ph', blocked), true,
    'a domain approved, the administrator revoked, then approved: a decision');
  assert.equal(canSendPhotos(UNDECIDED, 'nurse@gmail.com', blocked), false, 'no decision: nobody checked the licence');
  assert.equal(canSendPhotos({ ...UNDECIDED, via_domain: 'hospital.ph' }, 'nurse@hospital.ph', blocked), false, 'approved by a domain');
  const { decided_at: _unread, ...unread } = APPROVED;
  assert.equal(canSendPhotos(unread, 'nurse@gmail.com', blocked), false, 'a row read without decided_at fails closed');
  assert.equal(canSendPhotos(null, 'nurse@gmail.com', blocked), false);
  assert.equal(canSendPhotos(APPROVED, 'pharmacist@MedGuard.Demo', blocked), false, 'the shared demo login');
  assert.equal(canSendPhotos(APPROVED, 'pharmacist@medguard.demo', []), true);
});

test('stripJpegMetadata', () => {
  const stripped = stripJpegMetadata(jpeg(APP0, EXIF, DQT, COM, APP14));
  assert.deepEqual(stripped, jpeg(DQT, APP14), 'APP14 and the tables stay; APP0, EXIF and the comment go');
  assert.deepEqual([...stripped.subarray(0, 2)], [0xff, 0xd8]);
  assert.deepEqual(stripped.subarray(stripped.length - SCAN.length), SCAN, 'the scan is copied unchanged');
  assert.equal(stripped.includes('Exif'), false);
  assert.equal(stripped.includes('counter'), false);
  // XMP and IPTC ride in APP1 and APP13; APP15 is dropped too.
  assert.deepEqual(stripJpegMetadata(jpeg(segment(0xed, 'Photoshop 3.0'), segment(0xef, 'x'), DQT)), jpeg(DQT));

  assert.equal(stripJpegMetadata(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), null, 'a PNG');
  assert.equal(stripJpegMetadata(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x7f, 0xff]), Buffer.from('Exif')])), null,
    'a segment that runs past the end');
  assert.equal(stripJpegMetadata(Buffer.concat([Buffer.from([0xff, 0xd8]), APP0])), null, 'no scan at all');
});

// The final review of 2026-11-14: the first version copied everything from the first scan to the end
// of the data, so EXIF after the end of the image, or between the scans of a progressive JPEG, was kept.
const SOI = Buffer.from([0xff, 0xd8]);
const EOI = Buffer.from([0xff, 0xd9]);
const SOF2 = segment(0xc2, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const scanOf = (data) => Buffer.concat([segment(0xda, [1, 1, 0, 0, 0x3f, 0]), Buffer.from(data)]);
// The first scan holds a stuffed FF 00 and a restart marker FF D0, the second FF 00 and FF D7.
const FIRST = scanOf([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]);
const SECOND = scanOf([0x78, 0xff, 0x00, 0xff, 0xd7, 0x9a]);
const progressive = (...between) => Buffer.concat([SOI, SOF2, DQT, FIRST, ...between, SECOND, EOI]);

test('stripJpegMetadata drops EXIF placed after the end of the image', () => {
  const stripped = stripJpegMetadata(Buffer.concat([SENT, EXIF]));
  assert.deepEqual(stripped, jpeg(DQT));
  assert.deepEqual([...stripped.subarray(stripped.length - 2)], [0xff, 0xd9], 'ends with the end-of-image marker');
  assert.equal(stripped.includes('Exif'), false);
  assert.equal(stripped.includes('GPS'), false);
});

test('stripJpegMetadata drops bytes appended after the end of the image', () => {
  // A phone "motion photo" is a JPEG with an MP4 after its end marker.
  const video = Buffer.concat([Buffer.from('\0\0\0\x18ftypmp42'), Buffer.alloc(2000, 0xab)]);
  assert.deepEqual(stripJpegMetadata(Buffer.concat([SENT, video])), jpeg(DQT));
  // A second whole picture with its own metadata goes the same way.
  assert.deepEqual(stripJpegMetadata(Buffer.concat([SENT, SENT])), jpeg(DQT));
});

test('stripJpegMetadata drops metadata between the scans and keeps every scan byte for byte', () => {
  const stripped = stripJpegMetadata(progressive(EXIF, COM));
  assert.deepEqual(stripped, progressive());
  assert.equal(stripped.includes('Exif'), false);
  assert.equal(stripped.includes('counter'), false);
  assert.ok(stripped.includes(Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56])), 'the first scan: a stuffed byte and a restart marker');
  assert.ok(stripped.includes(Buffer.from([0x78, 0xff, 0x00, 0xff, 0xd7, 0x9a])), 'the second scan');
  // Tables and the like between scans are kept whole.
  assert.deepEqual(stripJpegMetadata(progressive(EXIF, DQT, COM)), progressive(DQT));
});

test('stripJpegMetadata drops APP0, thumbnails included, and keeps APP14', () => {
  const JFXX = segment(0xe0, Buffer.concat([Buffer.from('JFXX\0\x10'), Buffer.alloc(40, 0x77)]));
  assert.deepEqual(stripJpegMetadata(jpeg(APP0, JFXX, DQT, APP14)), jpeg(DQT, APP14));
  assert.deepEqual(stripJpegMetadata(jpeg(APP14, APP0)), jpeg(APP14));
  assert.equal(stripJpegMetadata(jpeg(APP0, JFXX, DQT)).includes('JFXX'), false);
});

test('stripJpegMetadata skips fill bytes before a marker', () => {
  const fill = Buffer.from([0xff, 0xff]);
  assert.deepEqual(stripJpegMetadata(Buffer.concat([SOI, fill, DQT, fill, EXIF, fill, SCAN])), jpeg(DQT));
  // After a scan the fill bytes belong to the scan data and come out as they went in; the marker is read after them.
  assert.deepEqual(stripJpegMetadata(Buffer.concat([SOI, SOF2, DQT, FIRST, fill, EXIF, SECOND, EOI])), Buffer.concat([SOI, SOF2, DQT, FIRST, fill, SECOND, EOI]));
  // Inside a scan a fill byte is scan data and comes out as it went in.
  const padded = Buffer.concat([SOI, DQT, scanOf([0x12, 0xff, 0x00, 0x34, 0xff, 0xff, 0xff, 0xd9])]);
  assert.deepEqual(stripJpegMetadata(padded), padded);
});

test('stripJpegMetadata refuses a segment whose length is under 2 or runs past the end', () => {
  const short = (length) => Buffer.concat([SOI, Buffer.from([0xff, 0xdb, 0x00, length, 0x00, 0x00]), SCAN]);
  assert.equal(stripJpegMetadata(short(0)), null, 'a length of 0');
  assert.equal(stripJpegMetadata(short(1)), null, 'a length of 1');
  assert.deepEqual(stripJpegMetadata(jpeg(segment(0xe1, ''), DQT)), jpeg(DQT), 'a length of 2 is an empty segment');
  const past = Buffer.from([0xff, 0xe1, 0x7f, 0xff, ...Buffer.from('Exif')]);
  assert.equal(stripJpegMetadata(Buffer.concat([SOI, DQT, scanOf([0x12]), past])), null, 'one after a scan');
  assert.equal(stripJpegMetadata(Buffer.concat([SOI, DQT, scanOf([0x12]), Buffer.from([0xff, 0xe1, 0x00])])), null, 'cut in its length');
  assert.equal(stripJpegMetadata(Buffer.concat([SOI, Buffer.from([0x45, 0x78]), DQT, SCAN])), null, 'a stray byte where a marker belongs');
});

test('stripJpegMetadata ends the output where the data ends when there is no end-of-image marker', () => {
  const cut = Buffer.concat([SOI, DQT, scanOf([0x12, 0xff, 0x00, 0x34])]);
  assert.deepEqual(stripJpegMetadata(Buffer.concat([SOI, EXIF, DQT, scanOf([0x12, 0xff, 0x00, 0x34])])), cut);
  assert.deepEqual(stripJpegMetadata(Buffer.concat([cut, Buffer.from([0xff])])), Buffer.concat([cut, Buffer.from([0xff])]), 'a last FF is scan data');
});

test('stripJpegMetadata keeps every other byte of a baseline JPEG in order', () => {
  const SOF0 = segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
  const DHT = segment(0xc4, Buffer.alloc(20, 3));
  const DRI = segment(0xdd, [0, 4]);
  assert.deepEqual(stripJpegMetadata(jpeg(APP0, DQT, SOF0, DHT, DRI)), jpeg(DQT, SOF0, DHT, DRI));
});

test('sending needs a checked licence', async () => {
  const w = world();
  assert.equal((await send(appFor(w), goodBody, {})).statusCode, 401);
  assert.equal((await send(appFor(w, { role: 'patient' }), goodBody)).statusCode, 403);
  for (const application of [{ ...APPROVED, licence_no: null }, { ...APPROVED, status: 'pending' }, null]) {
    const refused = world({ application });
    const res = await send(appFor(refused), goodBody);
    assert.equal(res.statusCode, 403, JSON.stringify(application));
    assert.equal(words(res), SENDER_WORDS);
    assert.deepEqual(refused.ops(), ['application'], 'refused before anything is stored');
  }
});

// Security review, 2026-11-14: a licence typed into an application that a work-email domain then
// approved was never checked by anyone, so it is not enough to send. Only a decision is proof.
test('a licence no administrator decided on cannot send', async () => {
  const w = world({ application: UNDECIDED });
  const res = await send(appFor(w), goodBody);
  assert.equal(res.statusCode, 403);
  assert.equal(words(res), SENDER_WORDS);
  assert.deepEqual(w.ops(), ['application']);
  // The reader selects the decision's date, so an unread column can never pass as decided.
  assert.match(w.log[0].text, /\bdecided_at\b/);

  const me = await appFor(world({ application: UNDECIDED })).inject({ url: '/api/auth/me', headers: AUTH });
  assert.equal(JSON.parse(me.payload).user.canSendPhotos, false);
});

test('a stranger is refused before the request is read', async () => {
  const w = world();
  const app = appFor(w);
  for (const payload of [undefined, {}, { ...goodBody, confirmed: false }]) {
    assert.equal((await send(app, payload, {})).statusCode, 401, JSON.stringify(payload));
  }
  const admin = adminFor(w);
  for (const [method, url, payload] of [
    ['GET', '/api/admin/photo-submissions'],
    ['GET', '/api/admin/photo-submissions/0/image'],
    ['POST', '/api/admin/photo-submissions/0/approve'],
    ['POST', '/api/admin/photo-submissions/0/reject', { reason: 'x'.repeat(201) }],
  ]) {
    assert.equal((await admin.inject({ method, url, payload })).statusCode, 401, `${method} ${url}`);
  }
  assert.deepEqual(w.ops(), []);
});

test('the unticked confirmation is refused', async () => {
  const w = world();
  for (const body of [{ ...goodBody, confirmed: false }, { ref: 'DR-XY1', image: goodBody.image }]) {
    const res = await send(appFor(w), body);
    assert.equal(res.statusCode, 400);
    assert.ok(JSON.parse(res.payload).fields.confirmed);
  }
  assert.equal(w.ops().some((op) => op === 'insert' || op === 'save'), false);
});

test('what is not a JPEG is refused', async () => {
  const w = world();
  for (const image of [
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x7f, 0xff]), Buffer.from('Exif')]),
  ]) {
    const res = await send(appFor(w), { ...goodBody, image: image.toString('base64') });
    assert.equal(res.statusCode, 400);
    assert.equal(words(res), 'That file is not a JPEG photo.');
  }
  assert.equal(w.ops().some((op) => op === 'insert' || op === 'save'), false);
});

test('an unknown or US registration is 404', async () => {
  const w = world({ registered: false });
  const res = await send(appFor(w), goodBody);
  assert.equal(res.statusCode, 404);
  assert.equal(words(res), 'That number is not a Philippine or Singapore registration.');
  assert.deepEqual(w.log.find((e) => e.op === 'box').params, ['DR-XY1']);
  assert.equal(w.ops().some((op) => op === 'insert' || op === 'save'), false);
});

test('a sent photo is stored without its metadata, on the private path', async () => {
  const w = world();
  const res = await send(appFor(w), goodBody);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(JSON.parse(res.payload), { success: true, data: { submissionId: 41, status: 'pending' } });

  const saved = w.log.find((e) => e.op === 'save');
  assert.match(saved.path, /^photo-submissions\/[0-9a-f-]{36}\.jpg$/);
  assert.deepEqual(saved.data, stripJpegMetadata(SENT));
  assert.equal(saved.data.includes('Exif'), false);
  assert.equal(saved.options.contentType, 'image/jpeg');
  assert.equal(saved.options.resumable, false);
  assert.equal(saved.options.metadata?.cacheControl, undefined, 'no public cache header');

  // The row first, naming the object it will hold, then the object.
  assert.deepEqual(w.ops(), ['application', 'box', 'insert', 'save']);
  assert.deepEqual(w.log.find((e) => e.op === 'insert').params, ['DR-XY1', 1, saved.path, config.photos.dailyMax]);
  assert.equal(w.paths().some((p) => p.startsWith('medicine-photos/')), false);
  assert.equal(w.ops().includes('product_photos write'), false);
});

test('one photo waits per box', async () => {
  const waiting = world({ alreadyWaiting: true });
  const res = await send(appFor(waiting), goodBody);
  assert.equal(res.statusCode, 409);
  assert.equal(words(res), 'A photo of this box is already waiting for review.');
  assert.equal(waiting.ops().includes('save'), false);

  const published = world({ published: true });
  const has = await send(appFor(published), goodBody);
  assert.equal(has.statusCode, 409);
  assert.equal(words(has), 'This box already has a photo.');
  assert.equal(published.ops().some((op) => op === 'insert' || op === 'save'), false);
});

test('the limit counts the last day', async () => {
  const w = world({ atLimit: true });
  const res = await send(appFor(w), goodBody);
  assert.equal(res.statusCode, 429);
  assert.equal(words(res), "You have sent today's limit of photos. Try again tomorrow.");
  assert.equal(w.ops().includes('save'), false, 'no object stored');
  const { text, params } = w.log.find((e) => e.op === 'insert');
  assert.match(text, /submitted_at > now\(\) - interval '1 day'/);
  assert.equal(params[3], config.photos.dailyMax);
});

test('a failed upload uses no allowance', async () => {
  const w = world({ saveFails: true });
  const res = await send(appFor(w), goodBody);
  assert.equal(res.statusCode, 502);
  assert.equal(words(res), 'The photo could not be stored. Try again.');
  assert.deepEqual(w.ops(), ['application', 'box', 'insert', 'save', 'unsend']);
  assert.deepEqual(w.log.find((e) => e.op === 'unsend').params, ['41']);
});

// The limiter's hook runs before preParsing, so a refused request counts as well.
test('the burst limit is keyed on the token', async () => {
  const app = Fastify();
  await app.register(rateLimit, { max: 100, timeWindow: '1 minute' });
  app.decorate('pg', { query: async () => ({ rows: [] }) });
  const refuse = async (request, reply) => reply.code(403).send({ success: false, error: 'No.' });
  for (const name of ['authenticate', 'authenticatePharmacist', 'authenticateAdmin']) app.decorate(name, refuse);
  app.register(submissionRoutes, { bucketName: 'test-bucket', getBucket: async () => ({}) });
  const sendAs = (token) => send(app, goodBody, { authorization: `Bearer ${token}` });
  const codes = [];
  for (let i = 0; i <= config.photos.rateMax; i += 1) codes.push((await sendAs('first')).statusCode);
  assert.deepEqual(codes, [...Array(config.photos.rateMax).fill(403), 429]);
  assert.equal((await sendAs('second')).statusCode, 403, 'another token has its own allowance');
});

test('a person sees only their own photos', async () => {
  const w = world({
    mine: [{
      submission_id: '41', ref: 'DR-XY1', brand: 'Biogesic', presentation: '500 mg Tablet', status: 'rejected',
      reason: 'The number is not readable.', submitted_at: DATE, user_id: 1, object_path: null, decided_by: 'admin-uid',
    }],
  });
  const res = await appFor(w, { role: 'patient' }).inject({ url: '/api/me/photo-submissions', headers: AUTH });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.payload).data, [{
    submissionId: 41, ref: 'DR-XY1', brand: 'Biogesic', presentation: '500 mg Tablet', status: 'rejected',
    reason: 'The number is not readable.', submittedAt: DATE.toISOString(),
  }]);
  const { text, params } = w.log.find((e) => e.op === 'mine');
  assert.deepEqual(params, [1]);
  assert.match(text, /ORDER BY s\.submitted_at DESC/);
  assert.equal((await appFor(w).inject({ url: '/api/me/photo-submissions' })).statusCode, 401);
});

test("the review routes are the administrator's", async () => {
  const w = world();
  for (const role of ['patient', 'pharmacist']) {
    const app = appFor(w, { role });
    for (const [method, url, payload] of [
      ['GET', '/api/admin/photo-submissions'],
      ['GET', '/api/admin/photo-submissions/41/image'],
      ['POST', '/api/admin/photo-submissions/41/approve'],
      ['POST', '/api/admin/photo-submissions/41/reject', {}],
    ]) {
      assert.equal((await app.inject({ method, url, payload, headers: AUTH })).statusCode, 403, `${role} ${method} ${url}`);
    }
  }
  assert.deepEqual(w.ops(), []);
});

test('the waiting list has one row per photo', async () => {
  const w = world({
    waiting: [{
      submission_id: '41', ref: 'DR-XY1', brand: 'Biogesic', product_id: 7, presentation: '500 mg Tablet', submitted_at: DATE,
      full_name: 'Dr A Reyes', profession: 'pharmacist', licence_no: '0012345', user_id: 9, object_path: PRIVATE,
    }],
  });
  const res = await adminFor(w).inject({ url: '/api/admin/photo-submissions', headers: AUTH });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.payload).data, [{
    submissionId: 41, ref: 'DR-XY1', brand: 'Biogesic', productId: 7, presentation: '500 mg Tablet',
    submittedAt: DATE.toISOString(), fullName: 'Dr A Reyes', profession: 'pharmacist', licenceNo: '0012345',
  }]);
  // A registration can be on two products: the box is read with a lateral LIMIT 1, never a plain join.
  const { text } = w.log.find((e) => e.op === 'waiting');
  assert.match(text, /LEFT JOIN LATERAL[\s\S]*LIMIT 1/);
  assert.doesNotMatch(text, /JOIN medguard\.product_registrations [a-z]+ ON/);
  assert.match(text, /ORDER BY s\.submitted_at, s\.submission_id/);
  assert.match(w.log.find((e) => e.op === 'waiting').text, /status = 'pending'/);
});

test('the image is the administrator\'s to see, and 404 once it is gone', async () => {
  const w = world();
  const res = await adminFor(w).inject({ url: '/api/admin/photo-submissions/41/image', headers: AUTH });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.payload), { success: true, data: { image: STORED.toString('base64') } });
  assert.deepEqual(w.log.find((e) => e.op === 'download').path, PRIVATE);

  for (const gone of [world({ submission: { ...WAITING, object_path: null } }), world({ gone: true }), world({ submission: null })]) {
    assert.equal((await adminFor(gone).inject({ url: '/api/admin/photo-submissions/41/image', headers: AUTH })).statusCode, 404);
  }
});

test('approving copies to the public path, publishes and cleans up', async () => {
  const w = world({ oldPath: OLD_PATH });
  const res = await decide(adminFor(w), 41, 'approve');
  assert.equal(res.statusCode, 200);
  assert.deepEqual(w.ops(), ['begin', 'lock', 'copy', 'publish', 'decide', 'commit', 'delete', 'delete']);

  const copy = w.log.find((e) => e.op === 'copy');
  assert.equal(copy.path, PRIVATE);
  assert.match(copy.dest, /^medicine-photos\/[0-9a-f-]{36}\.jpg$/);
  assert.equal(copy.options.cacheControl, YEAR_LONG);
  assert.equal(copy.options.contentType, 'image/jpeg');

  assert.deepEqual(w.log.find((e) => e.op === 'lock').params, [41, null], 'no owner: the administrator decides on any photo');
  // uploaded_by is the administrator who approved it (test-uid), never the sender (user 7).
  assert.deepEqual(w.log.find((e) => e.op === 'publish').params, ['DR-XY1', copy.dest, 'Photo: MedGuard contributor', 'test-uid']);
  const decided = w.log.find((e) => e.op === 'decide');
  assert.match(decided.text, /status = 'approved'/);
  assert.match(decided.text, /object_path = NULL/);
  assert.deepEqual(decided.params, [41, 'test-uid']);
  assert.deepEqual(w.log.filter((e) => e.op === 'delete').map((e) => e.path), [PRIVATE, OLD_PATH]);

  assert.deepEqual(JSON.parse(res.payload).data, {
    ref: 'DR-XY1', url: photoUrl('test-bucket', copy.dest), credit: 'Photo: MedGuard contributor', uploadedAt: DATE.toISOString(),
  });
});

test('if publishing fails, the copy goes and the photo keeps waiting', async () => {
  const w = world({ oldPath: OLD_PATH, publishFails: true });
  const res = await decide(adminFor(w), 41, 'approve');
  assert.equal(res.statusCode, 500);
  assert.deepEqual(w.ops(), ['begin', 'lock', 'copy', 'publish', 'rollback', 'delete']);
  const copy = w.log.find((e) => e.op === 'copy');
  assert.deepEqual(w.log.filter((e) => e.op === 'delete').map((e) => e.path), [copy.dest], 'the private object and the old photo stay');

  const refused = world({ oldPath: OLD_PATH, copyFails: true });
  const copyRes = await decide(adminFor(refused), 41, 'approve');
  assert.equal(copyRes.statusCode, 502);
  assert.equal(words(copyRes), 'The photo could not be published. Try again.');
  assert.deepEqual(refused.ops(), ['begin', 'lock', 'copy', 'rollback']);
});

test('approving twice answers 409 and copies nothing', async () => {
  const w = world({ submission: { ...WAITING, status: 'approved', object_path: null } });
  const res = await decide(adminFor(w), 41, 'approve');
  assert.equal(res.statusCode, 409);
  assert.deepEqual(w.ops(), ['begin', 'lock', 'rollback']);

  for (const decision of ['approve', 'reject']) {
    const none = world({ submission: null });
    const missing = await decide(adminFor(none), 99, decision, decision === 'reject' ? {} : undefined);
    assert.equal(missing.statusCode, 404, decision);
    assert.equal(none.ops().some((op) => ['copy', 'delete', 'decide'].includes(op)), false);
  }
});

test('rejecting deletes the image, then keeps the reason', async () => {
  const w = world();
  const res = await decide(adminFor(w), 41, 'reject', { reason: '  The number is not readable.  ' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(w.ops(), ['begin', 'lock', 'delete', 'decide', 'commit']);
  const deleted = w.log.find((e) => e.op === 'delete');
  assert.equal(deleted.path, PRIVATE);
  assert.deepEqual(deleted.options, { ignoreNotFound: true });
  const { text, params } = w.log.find((e) => e.op === 'decide');
  for (const set of [/object_path = NULL/, /status = 'rejected'/, /decided_by = \$2/, /decided_at = now\(\)/, /decision_reason = \$3/]) {
    assert.match(text, set);
  }
  assert.deepEqual(params, [41, 'test-uid', 'The number is not readable.']);

  const silent = world();
  assert.equal((await decide(adminFor(silent), 41, 'reject', {})).statusCode, 200);
  assert.equal(silent.log.find((e) => e.op === 'decide').params[2], null, 'no reason is stored as none');
});

test('a rejection that cannot delete the image answers 502 and the photo keeps waiting', async () => {
  const w = world({ deleteFails: true });
  const res = await decide(adminFor(w), 41, 'reject', { reason: 'Blurred' });
  assert.equal(res.statusCode, 502);
  assert.equal(words(res), 'The photo could not be deleted. Try again.');
  assert.deepEqual(w.ops(), ['begin', 'lock', 'delete', 'rollback']);
});

// Withdrawing (owner, 2026-11-14): the sender takes back a photo that is still waiting. The fake
// account is user 1; WAITING is user 7's. 'unsend' is the world's name for deleting a submission row.
const withdraw = (app, id = 41, headers = AUTH) => app.inject({ method: 'DELETE', url: `/api/me/photo-submissions/${id}`, headers });
const MINE = { ...WAITING, user_id: 1 };

test('a sender withdraws a waiting photo: the object goes, then the row', async () => {
  for (const role of ['pharmacist', 'patient']) {
    const w = world({ submission: MINE });
    const res = await withdraw(appFor(w, { role }));
    assert.equal(res.statusCode, 200, `${role}: access that has ended can still take a photo back`);
    assert.deepEqual(JSON.parse(res.payload), { success: true });
    assert.deepEqual(w.ops(), ['begin', 'lock', 'delete', 'unsend', 'commit']);
    const lock = w.log.find((e) => e.op === 'lock');
    assert.deepEqual(lock.params, [41, 1], 'by the photo and by the account that sent it');
    assert.match(lock.text, /user_id/);
    const deleted = w.log.find((e) => e.op === 'delete');
    assert.equal(deleted.path, PRIVATE);
    assert.deepEqual(deleted.options, { ignoreNotFound: true });
    assert.deepEqual(w.log.find((e) => e.op === 'unsend').params, [41]);
    assert.equal(w.ops().includes('decide'), false, 'no rejected row is left behind');
  }
});

test("someone else's photo, and none at all, answer the same 404 and nothing is touched", async () => {
  const others = world({ submission: WAITING });
  const res = await withdraw(appFor(others));
  assert.equal(res.statusCode, 404);
  assert.equal(words(res), 'Photo not found');
  assert.deepEqual(others.ops(), ['begin', 'lock', 'rollback']);

  const none = world({ submission: null });
  const missing = await withdraw(appFor(none), 99);
  assert.equal(missing.statusCode, 404);
  assert.equal(words(missing), words(res), 'nothing is learned about another account\'s photo');
});

test('a photo that has been reviewed cannot be withdrawn', async () => {
  const w = world({ submission: { ...MINE, status: 'approved', object_path: null } });
  const res = await withdraw(appFor(w));
  assert.equal(res.statusCode, 409);
  assert.equal(words(res), 'This photo has already been reviewed.');
  assert.deepEqual(w.ops(), ['begin', 'lock', 'rollback']);
});

test('a withdrawal that cannot delete the image answers 502 and the photo keeps waiting', async () => {
  const w = world({ submission: MINE, deleteFails: true });
  const res = await withdraw(appFor(w));
  assert.equal(res.statusCode, 502);
  assert.equal(words(res), 'The photo could not be deleted. Try again.');
  assert.deepEqual(w.ops(), ['begin', 'lock', 'delete', 'rollback'], 'the row is never deleted');
});

test('a stranger is refused before the photo number is read', async () => {
  const w = world({ submission: MINE });
  assert.equal((await withdraw(appFor(w), 41, {})).statusCode, 401);
  assert.equal((await withdraw(appFor(w), 'abc', {})).statusCode, 401, 'a bad number is not a 400 to a stranger');
  assert.equal((await withdraw(appFor(w), 'abc')).statusCode, 400);
  assert.deepEqual(w.ops(), []);
});

// Owner, 2026-11-14: a waiting photo stands on the strength of a checked licence, so it does not
// outlive it. The decision is committed first and its answer is the same as ever.
const DECIDED = {
  user_id: 7, email: 'a@hospital.ph', full_name: 'Dr A', licence_no: '123', profession: 'doctor', institution: null,
  status: 'rejected', created_at: DATE, decided_by: 'test-uid', decided_at: DATE, decision_reason: 'Lapsed',
};
const decideAccess = (app, decision) => app.inject({
  method: 'POST', url: `/api/admin/applications/7/${decision}`, headers: AUTH, payload: { ...(decision === 'approve' ? {} : { reason: 'Lapsed' }), seen: { status: 'approved', licenceNo: null, fullName: null, profession: null } },
});
const quietLog = (warnings = []) => ({
  level: 'info', info() {}, error() {}, debug() {}, fatal() {}, trace() {}, warn: (...args) => warnings.push(args), child() { return this; },
});

test('a rejection or revoke rejects the sender\'s waiting photos with the reason and deletes their images', async () => {
  for (const decision of ['reject', 'revoke']) {
    const w = world({ decided: DECIDED, pendingIds: [41, 42] });
    const res = await decideAccess(adminFor(w), decision);
    assert.equal(res.statusCode, 200, decision);
    assert.equal(JSON.parse(res.payload).data.status, 'rejected', 'the decision answers as before');

    // The decision commits first; then the waiting photos of that account, one transaction each.
    const ops = w.ops();
    assert.deepEqual(ops.slice(0, 5), ['begin', 'decision', 'block', 'commit', 'pending'], decision);
    assert.deepEqual(w.log.find((e) => e.op === 'pending').params, [7]);
    assert.match(w.log.find((e) => e.op === 'pending').text, /status = 'pending'/);
    assert.deepEqual(ops.slice(5), ['begin', 'lock', 'delete', 'decide', 'commit', 'begin', 'lock', 'delete', 'decide', 'commit']);
    assert.deepEqual(w.log.filter((e) => e.op === 'decide').map((e) => e.params),
      [[41, 'test-uid', ACCESS_ENDED_REASON], [42, 'test-uid', ACCESS_ENDED_REASON]]);
    assert.equal(ACCESS_ENDED_REASON, 'Professional access ended before this photo was reviewed.');
    assert.deepEqual(w.log.filter((e) => e.op === 'delete').map((e) => e.options), [{ ignoreNotFound: true }, { ignoreNotFound: true }]);
  }
});

test('an approval leaves the sender\'s photos alone', async () => {
  const w = world({ decided: { ...DECIDED, status: 'approved' }, pendingIds: [41] });
  assert.equal((await decideAccess(adminFor(w), 'approve')).statusCode, 200);
  assert.equal(w.ops().some((op) => ['pending', 'lock', 'delete'].includes(op)), false);
});

test('a photo that cannot be deleted stays waiting, and the revoke answers as before', async () => {
  const warnings = [];
  const w = world({ decided: DECIDED, pendingIds: [41, 42], deleteFails: true });
  const res = await decideAccess(adminFor(w, { logger: quietLog(warnings) }), 'revoke');
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.payload).data.status, 'rejected');
  assert.equal(w.ops().includes('decide'), false, 'no photo was recorded as rejected');
  assert.deepEqual(w.ops().filter((op) => op === 'rollback'), ['rollback', 'rollback'], 'each photo was tried, and each rolled back');
  assert.equal(warnings.length, 4, 'two from the storage, two saying the photo stays waiting');
});

test('a bucket that cannot be reached does not fail the revoke', async () => {
  const w = world({ decided: DECIDED, pendingIds: [41] });
  const errors = [];
  const logger = { ...quietLog(), error: (...args) => errors.push(args) };
  const app = buildApp(w.query, w.pool, 'patient', 'password', {
    admin: true, logger, photos: { bucketName: 'test-bucket', getBucket: async () => { throw new Error('storage unavailable'); } },
  });
  const res = await decideAccess(app, 'revoke');
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.payload).data.status, 'rejected');
  assert.equal(errors.length, 1);
});

test('with no bucket, or no such application, the decision is unchanged and no photo is looked for', async () => {
  const w = world({ decided: DECIDED, pendingIds: [41] });
  const res = await decideAccess(adminFor(w, { bucketName: null }), 'revoke');
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.payload).data.status, 'rejected');
  assert.equal(w.ops().some((op) => ['pending', 'lock', 'delete'].includes(op)), false);

  const none = world({ application: null, pendingIds: [41] });
  assert.equal((await decideAccess(adminFor(none), 'revoke')).statusCode, 404);
  assert.equal(none.ops().includes('pending'), false);
});

test('rejectWaitingOf counts what it rejected, and one failure does not stop the rest', async () => {
  const w = world({ pendingIds: [41, 42, 43] });
  const warnings = [];
  const log = { warn: (...args) => warnings.push(args) };
  let calls = 0;
  const bucket = {
    file: (path) => ({
      delete: async (options) => {
        calls += 1;
        if (calls === 1) throw new Error('storage down');
        return w.bucket.file(path).delete(options);
      },
    }),
  };
  const rejected = await rejectWaitingOf({ query: w.query, pool: w.pool }, bucket, { userId: 7, adminUid: 'test-uid', log });
  assert.equal(rejected, 2);
  assert.deepEqual(w.log.filter((e) => e.op === 'decide').map((e) => e.params[0]), [42, 43]);
  assert.equal(warnings.some(([, words]) => /could not be rejected/.test(words)), true);

  // It never throws, even when the list of waiting photos cannot be read.
  const broken = await rejectWaitingOf({ query: async () => { throw new Error('database down'); }, pool: w.pool }, bucket, {
    userId: 7, adminUid: 'test-uid', log,
  });
  assert.equal(broken, 0);
});

test('deleting an account deletes its waiting photos', async () => {
  const objects = [PRIVATE, 'photo-submissions/66666666-7777-8888-9999-000000000000.jpg'];
  const w = world({ accountObjects: objects });
  const res = await appFor(w).inject({ method: 'DELETE', url: '/api/me', headers: AUTH });
  assert.equal(res.statusCode, 200);
  // The objects are read before the rows cascade away, and deleted after them.
  assert.deepEqual(w.ops(), ['objects', 'account', 'delete', 'delete']);
  assert.deepEqual(w.log.find((e) => e.op === 'objects').params, [1]);
  assert.deepEqual(w.paths(), objects, 'a published photo stays');
  assert.equal(w.ops().includes('product_photos write'), false);

  const warnings = [];
  const logger = {
    level: 'info', info() {}, error() {}, debug() {}, fatal() {}, trace() {},
    warn: (...args) => warnings.push(args), child() { return this; },
  };
  const failing = world({ accountObjects: objects, deleteFails: true });
  const still = await appFor(failing, { logger }).inject({ method: 'DELETE', url: '/api/me', headers: AUTH });
  assert.equal(still.statusCode, 200, 'a storage failure does not stop the deletion');
  assert.ok(failing.ops().includes('account'));
  assert.equal(warnings.length, 2);
});

// Final review, 2026-11-14: the bucket lookup sat outside the quiet path, so a failure there answered
// 500 after the rows were gone, and the website stopped before it deleted the Firebase sign-in.
test('deleting an account still succeeds when the bucket cannot be reached, and logs the paths it left', async () => {
  const objects = [PRIVATE, 'photo-submissions/66666666-7777-8888-9999-000000000000.jpg'];
  const w = world({ accountObjects: objects });
  const errors = [];
  const logger = {
    level: 'info', info() {}, warn() {}, debug() {}, fatal() {}, trace() {},
    error: (...args) => errors.push(args), child() { return this; },
  };
  const app = buildApp(w.query, w.pool, 'pharmacist', 'password', {
    logger, photos: { bucketName: 'test-bucket', getBucket: async () => { throw new Error('storage unavailable'); } },
  });
  const res = await app.inject({ method: 'DELETE', url: '/api/me', headers: AUTH });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.payload), { success: true });
  assert.ok(w.ops().includes('account'), 'the rows are gone');
  assert.equal(errors.length, 1);
  assert.deepEqual(errors[0][0].objectPaths, objects, 'the objects nothing links to now are logged');
});

test('/api/auth/me says whether this account can send', async () => {
  const me = async (w, role, options) => JSON.parse((await appFor(w, { role, ...options }).inject({ url: '/api/auth/me', headers: AUTH })).payload).user;
  assert.equal((await me(world(), 'pharmacist')).canSendPhotos, true);
  // With no bucket the sending route answers 501, so the website must not offer the form.
  assert.equal((await me(world(), 'pharmacist', { bucketName: null })).canSendPhotos, false);
  assert.equal((await me(world({ application: { ...APPROVED, licence_no: null } }), 'pharmacist')).canSendPhotos, false);
  assert.equal((await me(world({ application: null }), 'patient')).canSendPhotos, false);
  // An approved licence on an account that is not a professional now (a Google sign-in) cannot send.
  assert.equal((await me(world(), 'patient')).canSendPhotos, false);
});

test('with no bucket set, sending and reviewing answer 501', async () => {
  const w = world();
  assert.equal((await send(appFor(w, { bucketName: null }), goodBody)).statusCode, 501);
  const admin = adminFor(w, { bucketName: null });
  assert.equal((await admin.inject({ url: '/api/admin/photo-submissions/41/image', headers: AUTH })).statusCode, 501);
  assert.equal((await decide(admin, 41, 'approve')).statusCode, 501);
  assert.equal((await decide(admin, 41, 'reject', {})).statusCode, 501);
  const taken = await withdraw(appFor(w, { bucketName: null }));
  assert.equal(taken.statusCode, 501);
  assert.equal(words(taken), NO_BUCKET_WORDS);
  assert.equal(w.ops().some((op) => ['insert', 'lock', 'image'].includes(op)), false);
});
