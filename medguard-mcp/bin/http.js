#!/usr/bin/env node
// MEDGUARD_API_URL=https://... node bin/http.js
import '../src/env.js';
import { createHttpServer } from '../src/http.js';

const baseUrl = process.env.MEDGUARD_API_URL;
if (!baseUrl) {
  console.error('MEDGUARD_API_URL is required (the MedGuard REST API this server reads from).');
  process.exit(1);
}

const port = process.env.PORT || 3001;
const host = process.env.HOST || '0.0.0.0';

const server = createHttpServer({ baseUrl });
server.listen(port, host, () => {
  console.error(`MedGuard MCP listening on ${host}:${port}/mcp -> ${baseUrl}`);
});

// Finish in-flight requests on Cloud Run's SIGTERM.
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
