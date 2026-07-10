const { test } = require('node:test');
const assert = require('node:assert');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { buildMcpServer } = require('../src/mcp/server');

// Connect an in-memory client to a server built over a mock pg.
async function connect(query) {
  const server = buildMcpServer({ query });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  return client;
}

test('MCP exposes the three reference tools', async () => {
  const client = await connect(async () => ({ rows: [], rowCount: 0 }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ['checkInteraction', 'getDrugInfo', 'listInteractionsBySeverity']);
  await client.close();
});

test('checkInteraction reports the looked-up severity', async () => {
  const row = { drug_1: 'Warfarin', drug_2: 'Acetylsalicylic acid', severity: 'critical', level: 'Major', mechanism: null };
  const client = await connect(async () => ({ rows: [row], rowCount: 1 }));
  const res = await client.callTool({ name: 'checkInteraction', arguments: { drugA: 'Warfarin', drugB: 'Acetylsalicylic acid' } });
  assert.match(res.content[0].text, /CRITICAL/);
  await client.close();
});

test('checkInteraction reports compatible when no row exists', async () => {
  const client = await connect(async () => ({ rows: [], rowCount: 0 }));
  const res = await client.callTool({ name: 'checkInteraction', arguments: { drugA: 'A', drugB: 'B' } });
  assert.match(res.content[0].text, /compatible/i);
  await client.close();
});
