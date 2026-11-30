import { test } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import authPlugin from '../src/plugins/auth.js';

// The real plugin: a malformed token is refused while decoding, before any network call, so this
// runs offline.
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

// The real plugin, with Firebase's verifier patched to accept a token offline.
import { getAuth } from 'firebase-admin/auth';
import config from '../src/config/index.js';

test('THE REAL ADMIN GUARD REFUSES A SIGNED-IN ACCOUNT THAT IS NOT THE ADMIN, AND ADMITS THE ADMIN', async () => {
  const client = {
    query: async (text) => (text.includes('RETURNING user_id')
      ? { rows: [{ user_id: 1, firebase_uid: 'x', email: 'a@b.ph', role: 'patient' }] } : { rows: [] }),
    release() {},
  };
  const app = Fastify();
  app.decorate('pg', { query: client.query, pool: { connect: async () => client } });
  await app.register(authPlugin);
  app.get('/admin-only', { preHandler: [app.authenticateAdmin] }, async () => ({ ok: true }));
  await app.ready();

  const auth = getAuth();
  const realVerify = auth.verifyIdToken;
  const realUids = config.admin.uids;
  const claims = (uid) => ({ uid, email: 'a@b.ph', email_verified: true, firebase: { sign_in_provider: 'password' } });
  try {
    config.admin.uids = new Set(['the-admin']);
    auth.verifyIdToken = async (token) => claims(token);
    const as = (token) => app.inject({ url: '/admin-only', headers: { authorization: `Bearer ${token}` } });
    const someone = await as('someone-else');
    assert.equal(someone.statusCode, 403);
    assert.deepEqual(JSON.parse(someone.payload), { success: false, error: 'This page is for the site administrator.' });
    assert.equal((await as('the-admin')).statusCode, 200);
  } finally {
    auth.verifyIdToken = realVerify;
    config.admin.uids = realUids;
    await app.close();
  }
});
