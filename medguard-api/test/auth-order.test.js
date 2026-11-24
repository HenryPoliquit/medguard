import { test } from 'node:test';
import assert from 'node:assert';
import { buildApp } from './helper.js';

// Every route that needs a credential checks it before it validates anything, so a stranger is
// refused with 401 and never learns from a 400 what a route expects. Swept over every route, so a
// new one cannot forget it.
test('a stranger is refused before any input is validated, on every signed-in route', async () => {
  const app = buildApp(async () => ({ rows: [] }));
  const routes = [];
  app.addHook('onRoute', (r) => {
    if (!r.url.startsWith('/api/public') && r.url !== '/health') routes.push(r);
  });
  await app.ready();
  assert.ok(routes.length > 30, `found ${routes.length} routes`);
  const wrong = [];
  for (const r of routes) {
    for (const method of [r.method].flat()) {
      if (method === 'HEAD') continue;
      const url = r.url.replace(/:[A-Za-z]+/g, 'abc') + '?limit=abc&offset=-1';
      const res = await app.inject({ method, url, ...(method === 'GET' || method === 'DELETE' ? {} : { payload: [] }) });
      if (res.statusCode !== 401) wrong.push(`${method} ${r.url}: ${res.statusCode}`);
    }
  }
  assert.deepEqual(wrong, []);
});
