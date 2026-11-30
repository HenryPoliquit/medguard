import Fastify from 'fastify';
import fp from 'fastify-plugin';
import errorHandler from '../src/plugins/errorHandler.js';
import trimBody from '../src/plugins/trimBody.js';
import authRoutes from '../src/routes/auth.js';
import drugsRoutes from '../src/routes/drugs.js';
import interactionsRoutes from '../src/routes/interactions.js';
import classesRoutes from '../src/routes/classes.js';
import chatRoutes from '../src/routes/chat.js';
import publicRoutes from '../src/routes/public.js';
import meRoutes from '../src/routes/me.js';
import adminRoutes from '../src/routes/admin.js';
import photoRoutes from '../src/routes/photos.js';
import photoSubmissionRoutes from '../src/routes/photoSubmissions.js';
import { isAdmin } from '../src/config/admin.js';
import config from '../src/config/index.js';

// Fake auth: a Bearer token is enough, offline. Attaches request.appUser with the tier from
// buildApp's `role`.
function makeFakeAuth(role, signInProvider, admin) {
  return fp(async function (app) {
    app.decorate('authenticate', async function (request, reply) {
      const header = request.headers.authorization || '';
      if (!header.startsWith('Bearer ')) {
        return reply.code(401).send({ success: false, error: 'Unauthorized' });
      }
      request.user = {
        uid: 'test-uid', email: 'pharmacist@example.com', name: 'Test Pharmacist',
        firebase: { sign_in_provider: signInProvider },
      };
      request.appUser = { user_id: 1, firebase_uid: 'test-uid', email: 'pharmacist@example.com', role };
      request.isAdmin = isAdmin(
        { uid: 'test-uid', signInProvider, emailVerified: true }, new Set(admin ? ['test-uid'] : []),
      );
    });
    app.decorate('authenticateAdmin', async function (request, reply) {
      const done = await app.authenticate.call(this, request, reply);
      if (reply.sent) return done;
      if (request.isAdmin !== true) {
        return reply.code(403).send({ success: false, error: 'This page is for the site administrator.' });
      }
    });
    app.decorate('authenticatePharmacist', async function (request, reply) {
      const done = await app.authenticate.call(this, request, reply);
      if (reply.sent) return done;
      if (request.appUser?.role !== 'pharmacist') {
        return reply.code(403).send({
          success: false,
          error: 'This endpoint is for verified healthcare professional accounts.',
        });
      }
    });
    // The service-key branch is a real-Firebase concern; tests exercise the human branch.
    app.decorate('authenticateClient', async function (request, reply) {
      return app.authenticatePharmacist.call(this, request, reply);
    });
  });
}

// A Fastify app with a mock `pg`: `query` is async (text, params) => { rows, rowCount }.
function buildApp(query, pool = {}, role = 'pharmacist', signInProvider = 'password', { admin = false, photos, logger } = {}) {
  const app = Fastify({ routerOptions: config.server.routerOptions, ...(logger ? { loggerInstance: logger } : {}) });
  app.decorate('pg', { query, pool });
  app.register(errorHandler);
  app.register(trimBody);
  app.register(makeFakeAuth(role, signInProvider, admin));
  app.register(authRoutes, photos);
  app.register(drugsRoutes);
  app.register(interactionsRoutes);
  app.register(classesRoutes);
  app.register(chatRoutes);
  app.register(publicRoutes);
  app.register(meRoutes, photos);
  app.register(adminRoutes, photos);
  app.register(photoRoutes, photos);
  app.register(photoSubmissionRoutes, photos);
  return app;
}

const AUTH = { authorization: 'Bearer test-token' };

export { buildApp, AUTH };
