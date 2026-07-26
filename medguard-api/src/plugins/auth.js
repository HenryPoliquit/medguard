import crypto from 'crypto';
import fastifyPlugin from 'fastify-plugin';
import admin from 'firebase-admin';

// Constant-time compare of two strings. timingSafeEqual throws on a length
// mismatch, so length is checked first — that leaks only the length, not the
// contents. Returns false for anything falsy so an unset key can never match.
function secretEquals(a, b) {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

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

  // preHandler for the reference-DATA routes (drugs, interactions, classes).
  // Accepts EITHER a Firebase ID token (a signed-in pharmacist in the SPA) OR a
  // long-lived service key — the credential a non-Firebase client presents.
  //
  // The non-Firebase client is `medguard-mcp`, which forwards whatever credential
  // its own caller supplied. So a Google ADK agent configured with MEDGUARD_SERVICE_KEY
  // reaches these routes through the MCP server without the MCP server ever holding
  // a secret of its own.
  //
  // Why a static key rather than a rotating token: ADK requires its MCPToolset to be
  // defined synchronously for Agent Engine / Cloud Run deployment, with no hook for
  // refreshing the headers it was constructed with (google/adk-python#2759). A
  // Firebase or Google-signed ID token expires in an hour with no supported way to
  // renew it in place, so the credential for that path has to be long-lived. Treat
  // MEDGUARD_SERVICE_KEY as a secret: Secret Manager in production, rotated by hand.
  //
  // If MEDGUARD_SERVICE_KEY is unset the service path simply does not exist — this
  // never widens access on its own.
  //
  // NOT applied to /api/auth/me (user-specific by definition) or /api/chat (the
  // agent's own front door, which takes a real pharmacist's token).
  fastify.decorate('authenticateClient', async function (request, reply) {
    const header = request.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) {
      return reply.code(401).send({ success: false, error: 'Unauthorized' });
    }
    if (secretEquals(token, process.env.MEDGUARD_SERVICE_KEY)) {
      request.user = { uid: 'service:medguard-mcp', service: true };
      return;
    }
    return fastify.authenticate.call(this, request, reply);
  });
}

export default fastifyPlugin(authPlugin);
