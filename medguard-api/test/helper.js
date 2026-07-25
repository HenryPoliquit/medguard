import Fastify from 'fastify';
import fp from 'fastify-plugin';
import errorHandler from '../src/plugins/errorHandler.js';
import authRoutes from '../src/routes/auth.js';
import drugsRoutes from '../src/routes/drugs.js';
import interactionsRoutes from '../src/routes/interactions.js';
import classesRoutes from '../src/routes/classes.js';
import chatRoutes from '../src/routes/chat.js';
import publicRoutes from '../src/routes/public.js';

// Fake auth plugin: same shape as the real Firebase plugin (401 without a Bearer
// token, otherwise attaches request.user) but without contacting Firebase, so
// route tests run offline. Token validity isn't checked — only presence.
const fakeAuth = fp(async function (app) {
  app.decorate('authenticate', async function (request, reply) {
    const header = request.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      return reply.code(401).send({ success: false, error: 'Unauthorized' });
    }
    request.user = { uid: 'test-uid', email: 'pharmacist@example.com', name: 'Test Pharmacist' };
  });
  // The data routes use authenticateClient (Firebase OR the service key). Token
  // validity isn't checked here either, so for route tests the two behave alike.
  app.decorate('authenticateClient', async function (request, reply) {
    return app.authenticate.call(this, request, reply);
  });
});

// Builds a Fastify app with a mock `pg` decorator so route tests run without a
// live database. `query` is an async (text, params) => { rows, rowCount }.
function buildApp(query, pool = {}) {
  const app = Fastify();
  app.decorate('pg', { query, pool });
  app.register(errorHandler);
  app.register(fakeAuth);
  app.register(authRoutes);
  app.register(drugsRoutes);
  app.register(interactionsRoutes);
  app.register(classesRoutes);
  app.register(chatRoutes);
  app.register(publicRoutes);
  return app;
}

const AUTH = { authorization: 'Bearer test-token' };

export { buildApp, AUTH };