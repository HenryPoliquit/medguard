const fastifyPlugin = require('fastify-plugin');
const admin = require('firebase-admin');

// Firebase Auth. Replaces the old JWT/bcrypt scheme and Supabase Auth.
// Routes verify Firebase ID tokens server-side via the Admin SDK.
//
// Dev: set FIREBASE_AUTH_EMULATOR_HOST (e.g. 127.0.0.1:9099) and the Admin SDK
//      verifies tokens against the local Auth emulator — no service account.
// Prod: provide GOOGLE_APPLICATION_CREDENTIALS (service-account JSON) so
//       applicationDefault() can supply real credentials.
async function authPlugin(fastify) {
  // The Auth emulator accepts unsigned tokens — never trust it in production.
  if (process.env.NODE_ENV === 'production' && process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error('FIREBASE_AUTH_EMULATOR_HOST must not be set in production (it accepts forged tokens).');
  }
  if (!admin.apps.length) {
    const projectId = process.env.FIREBASE_PROJECT_ID || 'medguard-dev';
    const useDefaultCreds = !!process.env.GOOGLE_APPLICATION_CREDENTIALS;
    admin.initializeApp({
      projectId,
      ...(useDefaultCreds ? { credential: admin.credential.applicationDefault() } : {}),
    });
    if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      fastify.log.info(`Firebase Auth emulator: ${process.env.FIREBASE_AUTH_EMULATOR_HOST}`);
    }
  }

  // preHandler that rejects requests without a valid Firebase ID token and
  // attaches the decoded token as request.user.
  fastify.decorate('authenticate', async function (request, reply) {
    const header = request.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) {
      return reply.code(401).send({ success: false, error: 'Unauthorized' });
    }
    try {
      request.user = await admin.auth().verifyIdToken(token);
    } catch (err) {
      request.log.warn({ err }, 'Firebase token verification failed');
      return reply.code(401).send({ success: false, error: 'Unauthorized' });
    }
  });
}

module.exports = fastifyPlugin(authPlugin);
