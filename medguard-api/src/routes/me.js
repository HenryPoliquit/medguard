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
import { checkInteractions } from '../services/interactions.js';
import {
  getPatientId,
  listMedications,
  addMedication,
  removeMedication,
  deleteAccount,
  applyForPharmacist,
} from '../services/users.js';
import { commonErrors, errorResponse, nullableString } from './schemas.js';

const medicationRow = {
  type: 'object',
  properties: {
    drug_id: { type: 'integer' },
    drug_name: { type: 'string' },
    // The name it was picked by (Panadol); null when added by its reference name.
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

async function routes(fastify) {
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
    preHandler: [fastify.authenticate],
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
        required: ['drug'],
        properties: {
          drug: { type: 'string', minLength: 1, maxLength: 200 },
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
                drug_id: { type: 'integer' },
                drug_name: { type: 'string' },
              },
            },
          },
        },
        400: { ...errorResponse, description: 'The label is not a name of that medicine' },
        404: { ...errorResponse, description: 'Not in the reference data' },
        409: { ...errorResponse, description: 'The list is already at its maximum size' },
        403: { ...errorResponse, description: 'Not a patient account' },
        ...commonErrors,
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const patientId = await requirePatient(request, reply, fastify);
    if (!patientId) return reply;
    const { added, unresolved, limit, badLabel } = await addMedication(
      fastify.pg, patientId, request.body.drug, request.body.label
    );
    if (badLabel) {
      return reply.code(400).send({
        success: false,
        error: `"${badLabel}" is not a name of ${request.body.drug} in the reference data, so it was not added.`,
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
        properties: { drugId: { type: 'integer' } },
        required: ['drugId'],
      },
      response: {
        200: { type: 'object', properties: { success: { type: 'boolean' } } },
        404: { ...errorResponse, description: 'Not on this shelf' },
        403: { ...errorResponse, description: 'Not a patient account' },
        ...commonErrors,
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const patientId = await requirePatient(request, reply, fastify);
    if (!patientId) return reply;
    const removed = await removeMedication(fastify.pg, patientId, request.params.drugId);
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
        + 'DDInter supplied. Returns `unresolved`, `duplications` and `unpublished` in the same '
        + 'envelope as '
        + 'POST /api/interactions/check so the two surfaces cannot drift apart.',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: { type: 'array', items: { type: 'object', additionalProperties: true } },
            unresolved: { type: 'array', items: { type: 'string' } },
            duplications: { type: 'array', items: { type: 'object', additionalProperties: true } },
            unpublished: { type: 'array', items: { type: 'object', additionalProperties: true } },
            count: { type: 'integer' },
          },
        },
        403: { ...errorResponse, description: 'Not a patient account' },
        ...commonErrors,
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const patientId = await requirePatient(request, reply, fastify);
    if (!patientId) return reply;
    const meds = await listMedications(fastify.pg, patientId);
    const names = meds.map((m) => m.drug_name);
    // One medicine cannot interact with itself, and checkInteractions would do the
    // work to say so. Answer directly.
    if (names.length < 2) {
      return { success: true, data: [], unresolved: [], duplications: [], unpublished: [], count: 0 };
    }
    const { interactions, unresolved, duplications, unpublished } =
      await checkInteractions(fastify.pg, names);
    return {
      success: true,
      data: interactions,
      unresolved,
      duplications,
      unpublished,
      count: interactions.length,
    };
  });

  fastify.post('/api/me/pharmacist-application', {
    schema: {
      tags: ['Account'],
      summary: 'Apply for the pharmacist tier',
      description:
        'Records a PENDING application with the name and PRC licence number supplied. '
        + 'It CANNOT grant the tier: a licence number is a claim until a person checks it '
        + 'against the PRC roster, and a route that let applicants set their own status would '
        + 'be self-assertion wearing a form. Approval is db/approve-pharmacist.js. An account '
        + 'already approved is left untouched.',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['fullName', 'licenceNo'],
        properties: {
          fullName: { type: 'string', minLength: 1, maxLength: 120 },
          licenceNo: { type: 'string', minLength: 1, maxLength: 20 },
          institution: { type: 'string', maxLength: 160 },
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
        403: { ...errorResponse, description: 'Not an email/password account' },
        ...commonErrors,
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    // Refused up front rather than queued: an approved Google account would still be
    // a patient, so accepting the application would waste the reviewer's time and
    // leave the applicant waiting for access that could never arrive.
    if (request.user.firebase?.sign_in_provider !== 'password') {
      return reply.code(403).send({
        success: false,
        error: 'Pharmacist access needs an account with an email address and password. '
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
    preHandler: [fastify.authenticate],
  }, async (request) => {
    await deleteAccount(fastify.pg, request.appUser.user_id);
    return { success: true };
  });
}

export default routes;
