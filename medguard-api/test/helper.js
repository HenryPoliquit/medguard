const Fastify = require('fastify');
const fp = require('fastify-plugin');
const errorHandler = require('../src/plugins/errorHandler');
const authRoutes = require('../src/routes/auth');
const drugsRoutes = require('../src/routes/drugs');
const interactionsRoutes = require('../src/routes/interactions');
const classesRoutes = require('../src/routes/classes');
const chatRoutes = require('../src/routes/chat');
const publicRoutes = require('../src/routes/public');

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

module.exports = { buildApp, AUTH };
