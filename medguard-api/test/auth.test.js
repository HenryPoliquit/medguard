import { test } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import authPlugin from '../src/plugins/auth.js';

// The real plugin, not the helper's fake: it must boot on the installed firebase-admin
// and turn a token it cannot verify into a 401, never a 500. A malformed token is
// refused while it is decoded, before any network call, so this runs offline.
async function realAuthApp() {
  const app = Fastify();
  app.decorate('pg', { query: async () => { throw new Error('no database in this test'); } });
  await app.register(authPlugin);
  app.get('/whoami', { preHandler: [app.authenticate] }, async (request) => ({ uid: request.user.uid }));
  return app;
}

test('the real auth plugin refuses a request with no token', async () => {
  const app = await realAuthApp();
  const res = await app.inject({ url: '/whoami' });
  assert.equal(res.statusCode, 401);
});

test('the real auth plugin refuses a forged token with 401, not 500', async () => {
  const app = await realAuthApp();
  const res = await app.inject({ url: '/whoami', headers: { authorization: 'Bearer not-a-real-token' } });
  assert.equal(res.statusCode, 401);
});

// The admin (docs/audit/2026-10-27-professional-access-spec.md §5): the owner's account, named by
// its Firebase UID in ADMIN_UIDS, signed in with a password and a verified email. The rule is
// one pure function, used by the real plugin and the tests' fake alike.
import { parseAdminUids, isAdmin } from '../src/config/admin.js';

test('NOBODY IS AN ADMIN UNLESS LISTED, AND AN EMPTY LIST ADMITS NO ONE', () => {
  const who = { uid: 'uidA', signInProvider: 'password', emailVerified: true };
  for (const raw of [undefined, '', ' , ', ',,']) {
    assert.equal(parseAdminUids(raw).size, 0, JSON.stringify(raw));
    assert.equal(isAdmin(who, parseAdminUids(raw)), false, JSON.stringify(raw));
  }
  assert.equal(isAdmin({ ...who, uid: '' }, parseAdminUids(' , ')), false);
  assert.equal(isAdmin({ ...who, uid: 'uidZ' }, parseAdminUids('uidA')), false);
});

test('the admin list is read as written, spaces and stray commas ignored', () => {
  assert.deepEqual([...parseAdminUids(' uidA, ,uidB,')].sort(), ['uidA', 'uidB']);
});

test('a listed account is the admin only with a password sign-in and a verified email', () => {
  const uids = parseAdminUids('uidA');
  assert.equal(isAdmin({ uid: 'uidA', signInProvider: 'password', emailVerified: true }, uids), true);
  assert.equal(isAdmin({ uid: 'uidA', signInProvider: 'google.com', emailVerified: true }, uids), false);
  assert.equal(isAdmin({ uid: 'uidA', signInProvider: 'password', emailVerified: false }, uids), false);
  assert.equal(isAdmin({ uid: 'uidA', signInProvider: null, emailVerified: true }, uids), false);
});

test('the real auth plugin has an admin guard, and it refuses a request with no token', async () => {
  const app = Fastify();
  app.decorate('pg', { query: async () => { throw new Error('no database in this test'); } });
  await app.register(authPlugin);
  app.get('/admin-only', { preHandler: [app.authenticateAdmin] }, async () => ({ ok: true }));
  assert.equal((await app.inject({ url: '/admin-only' })).statusCode, 401);
  await app.close();
});
