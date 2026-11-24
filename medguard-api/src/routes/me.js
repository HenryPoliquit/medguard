// The signed-in user's own account and medicine shelf.
//
// These are the only routes in MedGuard that write. Everything here is scoped to
// request.appUser — the patient id is read from the authenticated account and never
// taken from the request, so one user cannot address another's shelf by guessing an
// id. That is why there is no /api/patients/:id route and should not be one.
//
// The tier split lives here too. A pharmacist can query arbitrary drug sets through
// /api/interactions/check; a patient cannot, and instead gets
// GET /api/me/medications/check, which runs the same fixed lookup over the rows they
// have saved. Same severity source, narrower scope.
import config from '../config/index.js';
import { checkInteractions } from '../services/interactions.js';
import { defaultGetBucket, deleteQuietly } from '../services/photos.js';
import { privateObjectsOf } from '../services/photoSubmissions.js';
import {
  getPatientId,
  listMedications,
  addMedication,
  removeMedication,
  deleteAccount,
  applyForPharmacist,
} from '../services/users.js';
import {
  commonErrors, errorResponse, refused, nullableString, checkExtras, publicEntries, ambiguousResponse,
  interactionPairRow,
} from './schemas.js';

// A drug (picked by a generic or an alias), a product (picked by its brand) or a combination
// name (co-amoxiclav: its ingredients, whoever makes them).
const medicationRow = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['drug', 'product', 'combination'] },
    name: { ...nullableString, description: 'A combination name: the approved name, e.g. Co-amoxiclav' },
    drug_id: { type: ['integer', 'null'] },
    drug_name: nullableString,
    product_id: { type: ['integer', 'null'] },
    brand: nullableString,
    ingredients: { type: 'array', items: { type: 'string' } },
    // The name it was picked by: an alias for a drug, the brand for a product; null when a
    // drug was added by its reference name.
    label: nullableString,
    generic_name: nullableString,
    class_atc: nullableString,
    class_name: nullableString,
    note: nullableString,
    added_at: { type: 'string' },
  },
};

// A shelf belongs to a patients row, not to a tier. An account that was provisioned
// as a patient and later promoted KEEPS its shelf — dropping the row on promotion
// would silently destroy the medicines that person recorded. So this refuses only
// accounts that never had a patient profile, and it says so rather than returning an
// empty list, which would read as "you have no medicines".
async function requirePatient(request, reply, fastify) {
  const patientId = await getPatientId(fastify.pg, request.appUser.user_id);
  if (!patientId) {
    reply.code(403).send({
      success: false,
      error: 'This is a personal medicine list, available on patient accounts.',
    });
    return null;
  }
  return patientId;
}

async function routes(fastify, { bucketName = config.photos.bucket, getBucket = defaultGetBucket } = {}) {
  fastify.get('/api/me/medications', {
    schema: {
      tags: ['Account'],
      summary: 'The medicines on my shelf',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: { type: 'array', items: medicationRow },
            count: { type: 'integer' },
          },
        },
        403: { ...errorResponse, description: 'Not a patient account' },
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticate],
  }, async (request, reply) => {
    const patientId = await requirePatient(request, reply, fastify);
    if (!patientId) return reply;
    const rows = await listMedications(fastify.pg, patientId);
    return { success: true, data: rows, count: rows.length };
  });

  fastify.post('/api/me/medications', {
    schema: {
      tags: ['Account'],
      summary: 'Add a medicine to my shelf',
      description:
        'Resolves the name against drug name, generic, brand and INN alias, exactly as the '
        + 'pharmacist lookups do. A name that does not resolve is REPORTED and not stored: a '
        + 'shelf holding a drug the reference data has never heard of would produce an '
        + 'interaction check that looks complete and is not. `label` is the name it was '
        + 'picked by (a brand or alias), stored only if it names the same drug.',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          drug: { type: 'string', minLength: 1, maxLength: 200 },
          product_id: { type: 'integer', maximum: 2147483647, minimum: 1, description: 'The product picked from search' },
          label: { type: 'string', minLength: 1, maxLength: 200 },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: ['drug', 'product', 'combination'] },
                name: { type: 'string', description: 'A combination name' },
                drug_id: { type: 'integer' },
                drug_name: { type: 'string' },
                product_id: { type: 'integer' },
                brand: { type: 'string' },
                ingredients: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        },
        400: { ...errorResponse, description: 'The label is not a name of that medicine' },
        404: { ...errorResponse, description: 'Not in the reference data' },
        409: { ...ambiguousResponse, description: 'The list is full, or the name matches several products' },
        403: { ...errorResponse, description: 'Not a patient account' },
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticate],
  }, async (request, reply) => {
    const patientId = await requirePatient(request, reply, fastify);
    if (!patientId) return reply;
    const { drug = null, product_id: productId = null, label = null } = request.body ?? {};
    if ((drug == null) === (productId == null)) {
      return reply.code(400).send({ success: false, error: 'Give either a medicine name or a product, not both.' });
    }
    const { added, unresolved, limit, badLabel, ambiguous } = await addMedication(
      fastify.pg, patientId, { drug, productId, label }
    );
    if (badLabel) {
      return reply.code(400).send({
        success: false,
        error: `"${badLabel}" is not a name of ${drug ?? 'that product'} in the reference data, so it was not added.`,
      });
    }
    if (ambiguous) {
      return reply.code(409).send({
        success: false,
        error: `"${ambiguous.name}" matches several products. Pick one, so the right ingredients are saved.`,
        candidates: ambiguous.candidates,
      });
    }
    if (limit) {
      return reply.code(409).send({
        success: false,
        error: `Your list is full at ${limit} medicines. Remove one before adding another.`,
      });
    }
    if (!added) {
      // Same wording discipline as every other surface: not in the reference data is
      // not "no interaction" and is never phrased as reassurance.
      return reply.code(404).send({
        success: false,
        error: `"${unresolved}" is not in the reference data, so it was not added.`,
      });
    }
    return { success: true, data: added };
  });

  fastify.delete('/api/me/medications/:drugId', {
    schema: {
      tags: ['Account'],
      summary: 'Remove a medicine from my shelf',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: { drugId: { type: 'integer', maximum: 2147483647 } },
        required: ['drugId'],
      },
      response: {
        200: { type: 'object', properties: { success: { type: 'boolean' } } },
        404: { ...errorResponse, description: 'Not on this shelf' },
        403: { ...errorResponse, description: 'Not a patient account' },
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticate],
  }, async (request, reply) => {
    const patientId = await requirePatient(request, reply, fastify);
    if (!patientId) return reply;
    const removed = await removeMedication(fastify.pg, patientId, { drugId: request.params.drugId });
    if (!removed) {
      return reply.code(404).send({ success: false, error: 'That medicine is not on your list.' });
    }
    return { success: true };
  });

  fastify.delete('/api/me/medications/products/:productId', {
    schema: {
      tags: ['Account'],
      summary: 'Remove a product from my shelf',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: { productId: { type: 'integer', maximum: 2147483647 } },
        required: ['productId'],
      },
      response: {
        200: { type: 'object', properties: { success: { type: 'boolean' } } },
        404: { ...errorResponse, description: 'Not on this shelf' },
        403: { ...errorResponse, description: 'Not a patient account' },
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticate],
  }, async (request, reply) => {
    const patientId = await requirePatient(request, reply, fastify);
    if (!patientId) return reply;
    const removed = await removeMedication(fastify.pg, patientId, { productId: request.params.productId });
    if (!removed) {
      return reply.code(404).send({ success: false, error: 'That medicine is not on your list.' });
    }
    return { success: true };
  });

  fastify.delete('/api/me/medications/combinations/:name', {
    schema: {
      tags: ['Account'],
      summary: 'Remove a combination name (co-amoxiclav) from my shelf',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: { name: { type: 'string', minLength: 1, maxLength: 100 } },
        required: ['name'],
      },
      response: {
        200: { type: 'object', properties: { success: { type: 'boolean' } } },
        404: { ...errorResponse, description: 'Not on this shelf' },
        403: { ...errorResponse, description: 'Not a patient account' },
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticate],
  }, async (request, reply) => {
    const patientId = await requirePatient(request, reply, fastify);
    if (!patientId) return reply;
    const removed = await removeMedication(fastify.pg, patientId, { combinationName: request.params.name });
    if (!removed) {
      return reply.code(404).send({ success: false, error: 'That medicine is not on your list.' });
    }
    return { success: true };
  });

  fastify.get('/api/me/medications/check', {
    schema: {
      tags: ['Account'],
      summary: 'Interactions among the medicines on my shelf',
      description:
        'Runs the same fixed severity lookup the pharmacist checker uses, over the caller\'s '
        + 'own saved medicines only. Severity is never computed here; it is read from the row '
        + 'DDInter supplied. Returns `unresolved`, `duplications`, `unpublished` and `sameIngredient` '
        + 'in the same envelope as '
        + 'POST /api/interactions/check so the two surfaces cannot drift apart.',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: { type: 'array', items: interactionPairRow },
            count: { type: 'integer' },
            ...checkExtras,
          },
        },
        403: { ...errorResponse, description: 'Not a patient account' },
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticate],
  }, async (request, reply) => {
    const patientId = await requirePatient(request, reply, fastify);
    if (!patientId) return reply;
    const meds = await listMedications(fastify.pg, patientId);
    // One single medicine is nothing to check: answer directly, in the same envelope. One
    // COMBINATION is checked, as on /check: its maker combined its ingredients, and an empty
    // answer would show an all-clear for pairs nobody looked up (2026-10-27).
    const loneCombination = meds.length === 1 && (meds[0].ingredients?.length ?? 0) > 1;
    if (meds.length < 2 && !loneCombination) {
      return {
        success: true, data: [], count: 0, unresolved: [], ambiguous: [], duplications: [],
        unpublished: [], sameIngredient: [], entries: [],
      };
    }
    // Drugs and combination names by their names, products by id: the shelf holds exactly
    // what was picked, so a product is never re-resolved by its brand and can never come back
    // ambiguous. A product its source has since retired is still checked here, and only here.
    // A combination name that has left the list comes back unresolved, never as an all-clear.
    const r = await checkInteractions(
      fastify.pg,
      meds.filter((m) => m.kind !== 'product').map((m) => (m.kind === 'combination' ? m.name : m.drug_name)),
      meds.filter((m) => m.kind === 'product').map((m) => m.product_id),
      { includeRetired: true }
    );
    return {
      success: true,
      data: r.interactions,
      count: r.interactions.length,
      unresolved: r.unresolved,
      ambiguous: r.ambiguous,
      duplications: r.duplications,
      unpublished: r.unpublished,
      sameIngredient: r.sameIngredient,
      entries: publicEntries(r.entries),
    };
  });

  fastify.post('/api/me/pharmacist-application', {
    schema: {
      tags: ['Account'],
      summary: 'Apply for professional access (doctor, nurse or pharmacist)',
      description:
        'Records a PENDING application with the name and PRC licence number supplied. '
        + 'It CANNOT grant the tier: a licence number is a claim until a person checks it '
        + 'against the PRC roster, and a route that let applicants set their own status would '
        + 'be self-assertion wearing a form. The site administrator decides on the admin page '
        + '(or db/approve-pharmacist.js, the fallback). An account '
        + 'already approved is left untouched.',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['fullName', 'licenceNo', 'profession'],
        properties: {
          // A name has a letter and stays on one line. A licence has a digit, and only what a
          // licence number can hold; its exact form is for the person who checks it to judge.
          fullName: { type: 'string', minLength: 1, maxLength: 120, pattern: '^[^\\p{Cc}]*\\p{L}[^\\p{Cc}]*$' },
          licenceNo: { type: 'string', minLength: 1, maxLength: 20, pattern: '^[0-9A-Za-z -]*[0-9][0-9A-Za-z -]*$' },
          institution: { type: 'string', maxLength: 160 },
          profession: { type: 'string', enum: ['doctor', 'nurse', 'pharmacist'] },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            status: { type: 'string', enum: ['pending', 'approved'] },
          },
        },
        400: refused,
        403: { ...errorResponse, description: 'Not an email/password account' },
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticate],
  }, async (request, reply) => {
    // Refused up front rather than queued: an approved Google account would still be
    // a patient, so accepting the application would waste the reviewer's time and
    // leave the applicant waiting for access that could never arrive.
    if (request.user.firebase?.sign_in_provider !== 'password') {
      return reply.code(403).send({
        success: false,
        error: 'Professional access needs an account with an email address and password. '
          + 'Sign out and create one, then apply again.',
      });
    }
    const status = await applyForPharmacist(fastify.pg, request.appUser.user_id, request.body);
    return { success: true, status };
  });

  fastify.delete('/api/me', {
    schema: {
      tags: ['Account'],
      summary: 'Delete my account and everything in it',
      description:
        'Erases the account row; the profile and every saved medicine cascade with it. '
        + 'Storing health data creates a duty to delete it on request, so this is part of '
        + 'the feature rather than an extra. The Firebase account itself is separate and is '
        + 'deleted by the client.',
      security: [{ bearerAuth: [] }],
      response: {
        200: { type: 'object', properties: { success: { type: 'boolean' } } },
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticate],
  }, async (request) => {
    const userId = request.appUser.user_id;
    const waiting = await privateObjectsOf(fastify.pg, userId);
    await deleteAccount(fastify.pg, userId);
    // After the rows, so none names a missing object. A storage failure, the bucket lookup included,
    // is logged and leaves objects nothing links to; it never stops the deletion.
    if (waiting.length && bucketName) {
      try {
        const bucket = await getBucket(bucketName);
        for (const objectPath of waiting) await deleteQuietly(bucket, objectPath, request.log);
      } catch (err) {
        request.log.error({ err, objectPaths: waiting }, 'waiting photo objects could not be deleted');
      }
    }
    return { success: true };
  });
}

export default routes;
