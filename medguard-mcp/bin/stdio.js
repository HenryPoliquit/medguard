#!/usr/bin/env node
// stdio entry point — for local MCP clients (Claude Desktop, the MCP Inspector, an
// agent running on the same machine). Same five tools as the HTTP transport; only
// the wire differs.
//
// Credentials: there is no inbound header on stdio, so the user's own MedGuard
// credential comes from MEDGUARD_TOKEN. That is still the caller's credential — it
// lives in their MCP client config, not in this package.
//
// Example Claude Desktop entry:
//   {
//     "mcpServers": {
//       "medguard": {
//         "command": "npx",
//         "args": ["-y", "medguard-mcp"],
//         "env": {
//           "MEDGUARD_API_URL": "https://medguard-api.example.run.app",
//           "MEDGUARD_TOKEN": "..."
//         }
//       }
//     }
//   }
// Load .env before anything reads process.env.
import '../src/env.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createClient } from '../src/client.js';
import { buildMcpServer } from '../src/server.js';

const baseUrl = process.env.MEDGUARD_API_URL;
if (!baseUrl) {
  // stdout is the JSON-RPC channel — diagnostics must go to stderr or they corrupt
  // the protocol stream.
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
