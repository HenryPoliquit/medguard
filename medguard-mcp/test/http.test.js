// The MCP server over REAL HTTP, with a stub MedGuard API behind it.
//
// Ported from medguard-api/test/mcp-http.test.js and extended for what is new here:
// credential pass-through. server.test.js proves the tools; this proves the wire —
// the stateless transport, the 405 on non-POST, and that the caller's Authorization
// header reaches the upstream API unchanged.
//
// Two real HTTP servers, no database, no secrets.
import { test, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createHttpServer } from '../src/http.js';

const CRITICAL_ROW = {
  drug_1: 'Warfarin', drug_2: 'Acetylsalicylic acid',
  severity: 'critical', level: 'Major', mechanism: null,
};
const KNOWN = ['warfarin', 'acetylsalicylic acid'];

// Records what the upstream API saw, so the pass-through claim can be asserted
// rather than assumed.
const seen = [];

let apiServer;
let mcpServer;
let mcpUrl;

function send(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

before(async () => {
  // Stand-in for medguard-api: just enough to answer the endpoints the tools call.
  apiServer = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    seen.push({ path: url.pathname, auth: req.headers.authorization || null });

    // Mirror the real API: no credential, no data.
    if (!req.headers.authorization) return send(res, 401, { success: false, error: 'Unauthorized' });

    if (url.pathname === '/api/interactions/check') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const { drugs } = JSON.parse(body || '{}');
        const unresolved = drugs.filter((d) => !KNOWN.includes(d.toLowerCase()));
        const data = drugs.length - unresolved.length >= 2 ? [CRITICAL_ROW] : [];
        send(res, 200, { success: true, data, count: data.length, unresolved });
      });
      return;
    }
    if (url.pathname.startsWith('/api/interactions/')) {
      const drug = decodeURIComponent(url.pathname.split('/').pop());
      if (!KNOWN.includes(drug.toLowerCase())) {
        return send(res, 404, { success: false, error: `Drug not found in the reference data: ${drug}` });
      }
      return send(res, 200, { success: true, data: [CRITICAL_ROW], count: 1 });
    }
    if (url.pathname === '/api/drugs') {
      return send(res, 200, {
        success: true,
        data: [{ drug_name: 'Acetaminophen', generic_name: 'acetaminophen', matched_brand: 'Panadol' }],
        count: 1,
      });
    }
    return send(res, 404, { success: false, error: 'Not found' });
  });
  await new Promise((r) => apiServer.listen(0, '127.0.0.1', r));
  const apiUrl = `http://127.0.0.1:${apiServer.address().port}`;

  mcpServer = createHttpServer({ baseUrl: apiUrl, log: { error() {} } });
  await new Promise((r) => mcpServer.listen(0, '127.0.0.1', r));
  mcpUrl = `http://127.0.0.1:${mcpServer.address().port}/mcp`;
});

after(async () => {
  await new Promise((r) => mcpServer.close(r));
  await new Promise((r) => apiServer.close(r));
});

async function connect(token) {
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  });
  const client = new Client({ name: 'http-test', version: '1.0.0' });
  await client.connect(transport);
  return client;
}

test('stateless transport survives initialize -> tools/list over real HTTP', async () => {
  // Each POST gets a fresh server instance; if stateless mode needed session
  // continuity, tools/list would fail here.
  const client = await connect('tok-abc');
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'checkInteraction', 'checkInteractions', 'getDrugInfo', 'getMedicineRecord', 'getProductRecord',
    'listBrands', 'listClassMembers', 'listInteractionsBySeverity', 'listMedicines', 'searchDrugs',
  ]);
  await client.close();
});

test('the caller’s credential is forwarded verbatim to the API', async () => {
  // The whole premise of the split: this server holds no credential and attributes
  // every upstream call to whoever made the MCP request.
  seen.length = 0;
  const client = await connect('tok-passthrough-xyz');
  await client.callTool({
    name: 'checkInteraction',
    arguments: { drugA: 'Warfarin', drugB: 'Acetylsalicylic acid' },
  });
  const upstream = seen.find((s) => s.path === '/api/interactions/check');
  assert.ok(upstream, 'the API should have been called');
  assert.equal(upstream.auth, 'Bearer tok-passthrough-xyz');
  await client.close();
});

test('two callers reach the API as themselves, not as a shared identity', async () => {
  seen.length = 0;
  const a = await connect('tok-alice');
  const b = await connect('tok-bob');
  await a.callTool({ name: 'searchDrugs', arguments: { q: 'panad' } });
  await b.callTool({ name: 'searchDrugs', arguments: { q: 'panad' } });
  const auths = seen.filter((s) => s.path === '/api/drugs').map((s) => s.auth);
  assert.deepEqual(auths, ['Bearer tok-alice', 'Bearer tok-bob']);
  await a.close();
  await b.close();
});

test('tools/call round-trips a severity through both hops', async () => {
  const client = await connect('tok-abc');
  const res = await client.callTool({
    name: 'checkInteraction',
    arguments: { drugA: 'Warfarin', drugB: 'Acetylsalicylic acid' },
  });
  assert.match(res.content[0].text, /CRITICAL/);
  await client.close();
});

test('the grounding rule survives both network hops', async () => {
  const client = await connect('tok-abc');
  const res = await client.callTool({
    name: 'checkInteractions',
    arguments: { drugs: ['Warfarin', 'Acetylsalicylic acid', 'Notadrug'] },
  });
  const text = res.content[0].text;
  assert.match(text, /not in the reference data/i);
  assert.match(text, /Notadrug/);
  assert.equal(/\bcompatible\b/i.test(text), false);
  await client.close();
});

test('an upstream 404 becomes the not-in-data answer, not a transport error', async () => {
  const client = await connect('tok-abc');
  const res = await client.callTool({
    name: 'listInteractionsBySeverity',
    arguments: { drug: 'Notadrug' },
  });
  assert.notEqual(res.isError, true);
  assert.match(res.content[0].text, /not in the reference data/i);
  await client.close();
});

// This server authenticates nobody — it forwards. So a missing credential is not
// rejected here; it surfaces as the API's 401, reported as a failure rather than as
// an empty (and reassuring) result.
test('a missing credential surfaces the API 401 as a tool error', async () => {
  const client = await connect(null);
  const res = await client.callTool({
    name: 'checkInteraction',
    arguments: { drugA: 'Warfarin', drugB: 'Acetylsalicylic acid' },
  });
  assert.equal(res.isError, true);
  assert.match(res.content[0].text, /Unauthorized|refused/i);
  assert.match(res.content[0].text, /No lookup was performed/i);
  assert.equal(/\bcompatible\b/i.test(res.content[0].text), false);
  await client.close();
});

test('GET /mcp answers 405 with Allow, per the stateless spec', async () => {
  // The Python client is POST-only, but a client that probes for an SSE stream should
  // get a spec-correct refusal rather than a bare 404.
  const res = await fetch(mcpUrl);
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'POST');
});

test('health check answers without touching the upstream API', async () => {
  seen.length = 0;
  const base = mcpUrl.replace('/mcp', '');
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, 'ok');
  // A probe that fails because a dependency is down turns one outage into two.
  assert.equal(seen.length, 0, 'health must not call the API');
});

test('stateless mode hands out no session id', async () => {
  const res = await fetch(mcpUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: 'Bearer tok-abc',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'raw', version: '1' } },
    }),
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('mcp-session-id'), null);

  const body = await res.text();
  const payload = body.startsWith('event:') || body.startsWith('data:')
    ? JSON.parse(body.split('data: ')[1].split('\n')[0])
    : JSON.parse(body);
  assert.equal(payload.result.serverInfo.name, 'medguard');
  assert.ok(payload.result.instructions.includes('not generated clinical advice'));
});

// A close that fails after a request is logged; as an unhandled rejection it would stop the server.
test('a transport that fails to close is logged, and the server keeps answering', async (t) => {
  const { StreamableHTTPServerTransport } = await import('@modelcontextprotocol/sdk/server/streamableHttp.js');
  t.mock.method(StreamableHTTPServerTransport.prototype, 'close', () => Promise.reject(new Error('stuck')));
  const errors = [];
  const server = createHttpServer({ baseUrl: 'http://127.0.0.1:1', log: { error: (...a) => errors.push(a) } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const url = `http://127.0.0.1:${server.address().port}/mcp`;
  const initialize = () => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'raw', version: '1' } },
    }),
  }).then(async (res) => { await res.text(); return res.status; });

  assert.equal(await initialize(), 200);
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(errors.some(([words, err]) => words === 'MCP transport did not close:' && err.message === 'stuck'));
  assert.equal(await initialize(), 200);
});
