import crypto from 'crypto';
import fastifyPlugin from 'fastify-plugin';
import { initializeApp, getApps, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getOrProvisionUser } from '../services/users.js';
import config from '../config/index.js';
import { isAdmin } from '../config/admin.js';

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
  if (!getApps().length) {
    const projectId = process.env.FIREBASE_PROJECT_ID || 'medguard-dev';
    const useDefaultCreds = !!process.env.GOOGLE_APPLICATION_CREDENTIALS;
    initializeApp({
      projectId,
      ...(useDefaultCreds ? { credential: applicationDefault() } : {}),
    });
    if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      fastify.log.info(`Firebase Auth emulator: ${process.env.FIREBASE_AUTH_EMULATOR_HOST}`);
    }
  }

  // Route hook (preValidation, so a stranger is refused before any input is validated) that rejects requests without a valid Firebase ID token, attaches the
  // decoded token as request.user, and the MedGuard account as request.appUser.
  //
  // The account row is provisioned here rather than at signup because there is no
  // registration call to forget: any authenticated request establishes the account.
  // request.appUser.role is the tier, recomputed on every request, so adding a domain
  // to medguard.pharmacist_domains promotes an existing account on its next call.
  fastify.decorate('authenticate', async function (request, reply) {
    const header = request.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) {
      return reply.code(401).send({ success: false, error: 'Unauthorized' });
    }
    try {
      request.user = await getAuth().verifyIdToken(token);
    } catch (err) {
      request.log.warn({ err }, 'Firebase token verification failed');
      return reply.code(401).send({ success: false, error: 'Unauthorized' });
    }
    request.appUser = await getOrProvisionUser(fastify.pg, {
      uid: request.user.uid,
      email: request.user.email,
      // Firebase spells it email_verified in the decoded token.
      emailVerified: request.user.email_verified === true,
      // 'password' or 'google.com'. The pharmacist tier requires the former.
      signInProvider: request.user.firebase?.sign_in_provider || null,
    });
    // The site administrator (src/config/admin.js): a listed UID, a password sign-in and a
    // verified email. Read by authenticateAdmin and echoed by /api/auth/me.
    request.isAdmin = isAdmin({
      uid: request.user.uid,
      signInProvider: request.user.firebase?.sign_in_provider || null,
      emailVerified: request.user.email_verified === true,
    }, config.admin.uids);
  });

  // Hook for the admin routes: only the site administrator. Anyone else, including an
  // approved professional, gets 403. No route can make an account the admin.
  fastify.decorate('authenticateAdmin', async function (request, reply) {
    const done = await fastify.authenticate.call(this, request, reply);
    if (reply.sent) return done;
    if (request.isAdmin !== true) {
      return reply.code(403).send({ success: false, error: 'This page is for the site administrator.' });
    }
  });

  // Hook for the routes only a pharmacist may reach: the interaction data and
  // the enquiry agent. A patient account authenticates fine and is refused here with
  // 403, which is the honest answer — the credential is valid, the tier is not.
  //
  // The service key still passes, because that is how medguard-mcp and the ADK agent
  // reach the data; see authenticateClient below.
  fastify.decorate('authenticatePharmacist', async function (request, reply) {
    const done = await fastify.authenticate.call(this, request, reply);
    if (reply.sent) return done;
    if (request.appUser?.role !== 'pharmacist') {
      return reply.code(403).send({
        success: false,
        error: 'This endpoint is for verified healthcare professional accounts.',
      });
    }
  });

  // Hook for the reference-DATA routes (drugs, interactions, classes).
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
  // NOT applied to /api/auth/me or the /api/me/* routes (user-specific by
  // definition) or /api/chat (pharmacist-only, see authenticatePharmacist).
  //
  // A human token must now also carry the pharmacist tier. The service key does not:
  // it is not a person and has no account row, so the role check would have nothing
  // to read. That asymmetry is deliberate — the key is already a secret held only by
  // medguard-mcp and the agent.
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
    return fastify.authenticatePharmacist.call(this, request, reply);
  });
}

export default fastifyPlugin(authPlugin);
