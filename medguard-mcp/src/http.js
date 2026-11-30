import http from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createClient } from './client.js';
import { buildMcpServer } from './server.js';

// Stateless: a fresh McpServer and transport per POST, no session id. Holds no credential: the
// caller's Authorization goes to the API verbatim.

const MCP_PATH = '/mcp';

function jsonRpcError(res, status, code, message) {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }));
}

function createHttpServer({ baseUrl, log = console } = {}) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    // Liveness only: a probe that fails because the API is down turns one outage into two.
    if (req.method === 'GET' && url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', upstream: baseUrl, timestamp: new Date().toISOString() }));
      return;
    }

    if (url.pathname !== MCP_PATH) {
      jsonRpcError(res, 404, -32601, 'Not found');
      return;
    }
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