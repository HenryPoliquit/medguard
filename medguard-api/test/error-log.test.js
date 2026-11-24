import { test } from 'node:test';
import assert from 'node:assert';
import { Writable } from 'node:stream';
import Fastify from 'fastify';
import errorHandler from '../src/plugins/errorHandler.js';

// Audit, 2026-11-24: every refusal (a mistyped form, a 404, a spent allowance) was logged as an error,
// burying the real failures. A refusal is info; only a 5xx is an error.
test('a refusal is logged as info, and only a failure as an error', async () => {
  const lines = [];
  const stream = new Writable({ write(chunk, _enc, done) { lines.push(JSON.parse(chunk)); done(); } });
  const app = Fastify({ logger: { level: 'info', stream } });
  await app.register(errorHandler);
  app.post('/form', { schema: { body: { type: 'object', required: ['reason'], properties: { reason: { type: 'string' } } } } }, async () => ({}));
  app.get('/refused', async () => { throw Object.assign(new Error('Domain not found'), { statusCode: 404 }); });
  app.get('/broken', async () => { throw new Error('boom'); });

  const levelOf = async (inject) => {
    lines.length = 0;
    await app.inject(inject);
    return lines.find((l) => l.err)?.level;
  };
  const INFO = 30;
  const ERROR = 50;
  assert.equal(await levelOf({ method: 'POST', url: '/form', payload: {} }), INFO);
  assert.equal(await levelOf({ url: '/refused' }), INFO);
  assert.equal(await levelOf({ url: '/broken' }), ERROR);
  await app.close();
});
