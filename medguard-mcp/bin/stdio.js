#!/usr/bin/env node
// For local MCP clients. The caller's own credential comes from MEDGUARD_TOKEN in their client
// config.
import '../src/env.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createClient } from '../src/client.js';
import { buildMcpServer } from '../src/server.js';

const baseUrl = process.env.MEDGUARD_API_URL;
if (!baseUrl) {
  // stdout is the JSON-RPC channel: diagnostics go to stderr.
  console.error('MEDGUARD_API_URL is required (the MedGuard REST API this server reads from).');
  process.exit(1);
}

async function main() {
  const client = createClient({ baseUrl, token: process.env.MEDGUARD_TOKEN });
  const server = buildMcpServer(client);
  await server.connect(new StdioServerTransport());
  console.error(`MedGuard MCP (stdio) -> ${baseUrl}`);
}

main().catch((err) => {
  console.error('MedGuard MCP failed to start:', err);
  process.exit(1);
});
