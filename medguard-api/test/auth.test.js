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
