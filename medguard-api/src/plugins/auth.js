import crypto from 'crypto';
import fastifyPlugin from 'fastify-plugin';
import { initializeApp, getApps, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getOrProvisionUser } from '../services/users.js';
import config from '../config/index.js';
import { isAdmin } from '../config/admin.js';

// timingSafeEqual throws on unequal lengths; an unset key never matches.
function secretEquals(a, b) {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Dev may use FIREBASE_AUTH_EMULATOR_HOST; prod uses application default credentials.
async function authPlugin(fastify) {
  // The emulator accepts unsigned tokens.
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

  // preValidation, so a stranger is refused before validation. The account row is provisioned here,
  // and the role recomputed on every request.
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
      emailVerified: request.user.email_verified === true,
      signInProvider: request.user.firebase?.sign_in_provider || null,
    });
    request.isAdmin = isAdmin({
      uid: request.user.uid,
      signInProvider: request.user.firebase?.sign_in_provider || null,
      emailVerified: request.user.email_verified === true,
    }, config.admin.uids);
  });

  fastify.decorate('authenticateAdmin', async function (request, reply) {
    const done = await fastify.authenticate.call(this, request, reply);
    if (reply.sent) return done;
    if (request.isAdmin !== true) {
      return reply.code(403).send({ success: false, error: 'This page is for the site administrator.' });
    }
  });

  // A patient gets 403; the service key still passes, as medguard-mcp and the agent use it.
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

  // A Firebase token with the pharmacist tier, or MEDGUARD_SERVICE_KEY (medguard-mcp forwards its
  // caller's).
  // Static because ADK cannot refresh MCPToolset headers (google/adk-python#2759); unset means no
  // service path.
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
