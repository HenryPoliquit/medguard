import { test } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import db from '../src/db/index.js';

// An idle client's error (Cloud SQL restarting, a dropped connection) is emitted on the Pool, and
// an EventEmitter's 'error' with no listener throws: the whole API would exit. The pool logs it
// instead, and the next query gets a fresh client.
test('an idle client failing is logged, and does not bring the API down', async () => {
  const logged = [];
  const logger = {
    level: 'info', child() { return this; },
    info() {}, warn() {}, debug() {}, trace() {}, fatal() {},
    error(obj, msg) { logged.push({ obj, msg }); },
  };
  // Nothing listens on port 1, so the startup check fails at once, with no database needed.
  const saved = { ...process.env };
  Object.assign(process.env, { DB_HOST: '127.0.0.1', DB_PORT: '1', DB_SSL: 'false' });
  const app = Fastify({ loggerInstance: logger });
  try {
    app.register(db);
    await app.ready();
    // The failed startup check keeps the error itself, not only the words.
    assert.ok(logged.some((l) => l.obj?.err instanceof Error && /connection failed/i.test(l.msg)), JSON.stringify(logged));
    app.pg.pool.emit('error', new Error('terminating connection due to administrator command'));
    assert.ok(logged.some((l) => /terminating connection/.test(l.obj?.err?.message)));
  } finally {
    await app.close();
    process.env = saved;
  }
});
