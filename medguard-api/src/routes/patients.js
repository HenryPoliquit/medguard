// Shapes patient + medication rows into the camelCase the frontend renders.
const PATIENT_SELECT = `
  SELECT
    p.code,
    p.name,
    p.age,
    p.sex,
    to_char(p.date_of_birth, 'FMMonth DD, YYYY')        AS "dateOfBirth",
    p.address,
    p.contact_number                                    AS "contactNumber",
    p.national_id                                       AS "nationalId"
  FROM medguard.patients p
  WHERE p.code = $1
`;

const MEDS_SELECT = `
  SELECT
    d.drug_name                              AS name,
    pm.dosage,
    pm.frequency,
    to_char(pm.start_date, 'MM-DD-YYYY')     AS "startDate",
    to_char(pm.end_date,   'MM-DD-YYYY')     AS "endDate",
    pm.prescriber
  FROM medguard.patient_medications pm
  JOIN medguard.drugs d ON pm.drug_id = d.drug_id
  WHERE pm.patient_id = (SELECT id FROM medguard.patients WHERE code = $1)
  ORDER BY pm.start_date DESC, d.drug_name
`;

const codeParams = {
  params: {
    type: 'object',
    required: ['code'],
    properties: { code: { type: 'string', minLength: 1, maxLength: 20 } }
  }
};

const addMedSchema = {
  params: codeParams.params,
  body: {
    type: 'object',
    required: ['drug', 'dosage'],
    properties: {
      drug: { type: 'string', minLength: 1 },
      dosage: { type: 'string', minLength: 1 },
      frequency: { type: 'string' },
      prescriber: { type: 'string' }
    }
  }
};

async function routes(fastify, options) {
  // GET /api/patients/:code — patient profile with their medication ledger.
  fastify.get('/api/patients/:code', {
    schema: codeParams,
    preHandler: [fastify.authenticate]
  }, async (request, reply) => {
    const { code } = request.params;
    try {
      const patientResult = await fastify.pg.query(PATIENT_SELECT, [code]);
      if (patientResult.rowCount === 0) {
        return reply.code(404).send({ success: false, error: 'Patient not found' });
      }
      const medsResult = await fastify.pg.query(MEDS_SELECT, [code]);
      const patient = { ...patientResult.rows[0], medications: medsResult.rows };
      return { success: true, data: patient };
    } catch (err) {
      fastify.log.error(err);
      return reply.code(500).send({ success: false, error: 'Internal Server Error' });
    }
  });

  // POST /api/patients/:code/medications — append a medication to the ledger.
  fastify.post('/api/patients/:code/medications', {
    schema: addMedSchema,
    preHandler: [fastify.authenticate]
  }, async (request, reply) => {
    const { code } = request.params;
    const { drug, dosage, frequency, prescriber } = request.body;
    // Lookup + insert in one transaction. Drug match is case-insensitive and
    // brand/generic-aware, consistent with the interaction lookups.
    const client = await fastify.pg.pool.connect();
    try {
      await client.query('BEGIN');
      const lookup = await client.query(`
        SELECT p.id AS patient_id, d.drug_id
        FROM medguard.patients p
        CROSS JOIN medguard.drugs d
        WHERE p.code = $1
          AND (
            lower(d.drug_name) = lower($2)
            OR lower(d.generic_name) = lower($2)
            OR EXISTS (SELECT 1 FROM unnest(d.brand_names) b WHERE lower(b) = lower($2))
          )
        LIMIT 1
      `, [code, drug]);

      if (lookup.rowCount === 0) {
        await client.query('ROLLBACK');
        return reply.code(404).send({ success: false, error: 'Unknown patient or drug' });
      }

      const { patient_id, drug_id } = lookup.rows[0];
      await client.query(`
        INSERT INTO medguard.patient_medications
          (patient_id, drug_id, dosage, frequency, start_date, prescriber)
        VALUES ($1, $2, $3, $4, CURRENT_DATE, $5)
      `, [patient_id, drug_id, dosage, frequency || 'As prescribed', prescriber || 'Counter pharmacist']);
      await client.query('COMMIT');

      const medsResult = await fastify.pg.query(MEDS_SELECT, [code]);
      return reply.code(201).send({ success: true, data: medsResult.rows });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      fastify.log.error(err);
      return reply.code(500).send({ success: false, error: 'Internal Server Error' });
    } finally {
      client.release();
    }
  });
}

module.exports = routes;
