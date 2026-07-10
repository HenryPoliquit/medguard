const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { buildMcpServer } = require('../mcp/server');

// Mounts the MCP server at POST /mcp using the streamable-HTTP transport in
// stateless mode (a fresh server + transport per request — fine for these
// read-only reference lookups). The tools call the same service functions as
// the REST API, so there is a single source of truth.
async function routes(fastify) {
  fastify.post('/mcp', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const server = buildMcpServer(fastify.pg);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });

    reply.raw.on('close', () => {
      transport.close();
      server.close();
    });

    try {
      await server.connect(transport);
      // Hand the raw response to the transport; Fastify must not also reply.
      reply.hijack();
      await transport.handleRequest(request.raw, reply.raw, request.body);
    } catch (err) {
      fastify.log.error(err);
      if (!reply.raw.headersSent) {
        reply.raw.writeHead(500, { 'Content-Type': 'application/json' });
        reply.raw.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null }));
      }
    }
  });
}

module.exports = routes;
