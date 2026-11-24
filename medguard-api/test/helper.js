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

// Fake auth plugin: same shape as the real Firebase plugin (401 without a Bearer
// token, otherwise attaches request.user) but without contacting Firebase, so
// route tests run offline. Token validity isn't checked — only presence.
//
// It also attaches request.appUser, because the real plugin provisions an account
// row on every authenticated request and the routes read the tier off it. The tier
// is controlled per-test with the `role` argument to buildApp: pass 'patient' to
// exercise the 403 paths without needing a database.
// `admin` lists the fake user's UID as the site administrator; isAdmin still applies its own
// rule, so a Google sign-in is never the admin here either.
function makeFakeAuth(role, signInProvider, admin) {
  return fp(async function (app) {
    app.decorate('authenticate', async function (request, reply) {
      const header = request.headers.authorization || '';
      if (!header.startsWith('Bearer ')) {
        return reply.code(401).send({ success: false, error: 'Unauthorized' });
      }
      request.user = {
        uid: 'test-uid', email: 'pharmacist@example.com', name: 'Test Pharmacist',
        // The pharmacist tier requires 'password'; Google sign-in never holds it.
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
    // Valid credential, wrong tier is a 403 — distinct from 401, because retrying
    // with a fresher token will not help.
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
    // The data routes use authenticateClient (service key OR a pharmacist token).
    // The service-key branch is a real-Firebase concern, so tests exercise the
    // human branch, which is the one carrying the tier check.
    app.decorate('authenticateClient', async function (request, reply) {
      return app.authenticatePharmacist.call(this, request, reply);
    });
  });
}

// Builds a Fastify app with a mock `pg` decorator so route tests run without a
// live database. `query` is an async (text, params) => { rows, rowCount }.
// `role` sets the authenticated account's tier, `signInProvider` how it signed in,
// `pool` backs the transaction path, `photos` stubs the bucket ({ bucketName, getBucket }) for every
// route that reaches it, and `logger` stands in for Fastify's, to see what a route logs.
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
