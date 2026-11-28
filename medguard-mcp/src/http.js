import http from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createClient } from './client.js';
import { buildMcpServer } from './server.js';

// Streamable-HTTP transport, on node:http — no web framework. The SDK's transport
// reads the request stream itself, so there is nothing to parse here and no
// response-hijacking dance; a framework would be pure overhead.
//
// Stateless: a fresh McpServer + transport per POST, no session id. The SDK performs
// no session validation in this mode, so the initialize handshake landing on one
// instance and tools/list on another is fine. Verified against the SDK's own HTTP
// client and against the Python client (the one Google ADK uses).
//
// Credentials: this server holds NONE. The caller's Authorization header is forwarded
// verbatim to the MedGuard API, which decides whether it is good. That keeps this a
// pure protocol adapter — deployable by anyone, against any MedGuard instance, with
// every request attributed to whoever actually made it.

const MCP_PATH = '/mcp';

function jsonRpcError(res, status, code, message) {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }));
}

function createHttpServer({ baseUrl, log = console } = {}) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    // Liveness only — it says nothing about the upstream API, deliberately: a probe
    // that fails because a dependency is down turns one outage into two.
    if (req.method === 'GET' && url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', upstream: baseUrl, timestamp: new Date().toISOString() }));
      return;
    }

    if (url.pathname !== MCP_PATH) {
      jsonRpcError(res, 404, -32601, 'Not found');
      return;
    }
    // Stateless mode never serves a GET SSE stream or a DELETE session teardown.
    // 405 with Allow is the spec-correct answer, and more useful to a client than 404.
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST', 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        jsonrpc: '2.0',
        error: { code: -32601, message: 'This server is stateless; use POST.' },
        id: null,
      }));
      return;
    }

    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : null;

    const server = buildMcpServer(createClient({ baseUrl, token }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });

    // A close that fails must not become an unhandled rejection, which would stop the server.
    const closed = (what) => (err) => log.error(`MCP ${what} did not close:`, err);
    res.on('close', () => {
      transport.close().catch(closed('transport'));
      server.close().catch(closed('server'));
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch (err) {
      log.error('MCP request failed:', err);
      jsonRpcError(res, 500, -32603, 'Internal server error');
    }
  });
}

export { createHttpServer, MCP_PATH };