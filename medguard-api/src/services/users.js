import crypto from 'node:crypto';
import { drugNameMatches } from './nameMatch.js';
import { resolveEntries } from './resolve.js';

// The only service that writes: accounts and shelves, health data that is not regenerable.

const PHARMACIST_SIGN_IN_PROVIDER = 'password';

// The same cap as /api/interactions/check: the whole shelf goes into checkInteractions().
const MAX_SHELF = 25;

// Pharmacist when the PRC licence was approved by a person, or a verified email is on a published
// domain.
// Password sign-in only: Google is the public route and never holds the tier. Fail-closed on a
// missing provider.
async function roleFor(pg, { uid, email, emailVerified, signInProvider }) {
  if (signInProvider !== PHARMACIST_SIGN_IN_PROVIDER) {
    return { role: 'patient', institution: null, autoApproved: false };
  }

  // Checked first, so an email change never revokes a decision about a named licence.
  const decided = await pg.query(
    `SELECT ph.institution, ph.status, ph.decided_at
       FROM medguard.pharmacists ph
       JOIN medguard.app_users u ON u.user_id = ph.user_id
      WHERE u.firebase_uid = $1`,
    [uid]
  );
  const row = decided.rows[0];
  if (row?.status === 'approved') {
    return { role: 'pharmacist', institution: row.institution, autoApproved: false };
  }
  // The administrator's decision outranks a domain: a decided row is read before the domain check.
  if (row && (row.status === 'rejected' || row.decided_at != null)) {
    return { role: 'patient', institution: null, autoApproved: false };
  }

  if (!emailVerified || !email) return { role: 'patient', institution: null, autoApproved: false };
  // Survives deleting the account and signing up again.
  const blocked = await pg.query('SELECT 1 FROM medguard.domain_blocks WHERE email_sha256 = $1', [emailFingerprint(email)]);
  if (blocked.rows.length) return { role: 'patient', institution: null, autoApproved: false };
  const domain = String(email).toLowerCase().split('@').pop();
  if (!domain) return { role: 'patient', institution: null, autoApproved: false };
  const res = await pg.query(
    `SELECT institution
       FROM medguard.pharmacist_domains
      WHERE domain = $1 AND status = 'published'`,
    [domain]
  );
  if (!res.rows.length) return { role: 'patient', institution: null, autoApproved: false };
  return { role: 'pharmacist', institution: res.rows[0].institution || domain, autoApproved: true, viaDomain: domain };
}

// Provisioned on first sight; the role is recomputed on every call. One transaction.
async function getOrProvisionUser(pg, claims) {
  const { uid, email = null, emailVerified = false, signInProvider = null } = claims;
  if (!uid) throw new Error('getOrProvisionUser requires a uid');

  const tier = await roleFor(pg, { uid, email, emailVerified, signInProvider });
  let { role, institution } = tier;
  let viaDomain = tier.viaDomain ?? null;
  const client = await pg.pool.connect();
  try {
    await client.query('BEGIN');

    // Re-read FOR SHARE, so a sign-in during an unpublish waits and cannot re-approve.
    if (viaDomain) {
      const still = await client.query(
        `SELECT 1 FROM medguard.pharmacist_domains WHERE domain = $1 AND status = 'published' FOR SHARE`,
        [viaDomain]
      );
      if (!still.rows.length) {
        role = 'patient';
        institution = null;
        viaDomain = null;
      }
    }

    const upsert = await client.query(
      `INSERT INTO medguard.app_users (firebase_uid, email, role, last_seen_at)
            VALUES ($1, $2, $3, NOW())
       ON CONFLICT (firebase_uid) DO UPDATE
              SET email = EXCLUDED.email,
                  role = EXCLUDED.role,
                  last_seen_at = NOW()
            -- Written only when something changed, or hourly for last_seen_at: otherwise every request
            -- rewrote the row, and one person's requests sent together waited on each other's lock.
            WHERE (medguard.app_users.email, medguard.app_users.role) IS DISTINCT FROM (EXCLUDED.email, EXCLUDED.role)
               OR medguard.app_users.last_seen_at IS NULL
               OR medguard.app_users.last_seen_at < NOW() - interval '1 hour'
         RETURNING user_id, firebase_uid, email, role, created_at`,
      [uid, email || '', role]
    );
    const user = upsert.rows[0] ?? (await client.query(
      'SELECT user_id, firebase_uid, email, role, created_at FROM medguard.app_users WHERE firebase_uid = $1',
      [uid]
    )).rows[0];

    // A promoted user keeps the patient row, or their medicine list would go with it.
    if (role === 'pharmacist') {
      // Only the domain path writes here, after the FOR SHARE re-check; status is never downgraded
      // by a sign-in.
      if (viaDomain) await client.query(
        `INSERT INTO medguard.pharmacists (user_id, institution, status, via_domain)
              VALUES ($1, $2, 'approved', $3)
         ON CONFLICT (user_id) DO UPDATE
                -- What the applicant typed wins over the domain's name for their workplace.
                SET institution = COALESCE(medguard.pharmacists.institution, EXCLUDED.institution),
                    status = 'approved',
                    via_domain = COALESCE(EXCLUDED.via_domain, medguard.pharmacists.via_domain)
              WHERE medguard.pharmacists.status <> 'rejected' AND medguard.pharmacists.decided_at IS NULL`,
        [user.user_id, institution, viaDomain]
      );
    } else {
      await client.query(
        `INSERT INTO medguard.patients (user_id)
              VALUES ($1)
         ON CONFLICT (user_id) DO NOTHING`,
        [user.user_id]
      );
    }

    await client.query('COMMIT');
    return user;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function getPatientId(pg, userId) {
  const res = await pg.query(
    `SELECT patient_id FROM medguard.patients WHERE user_id = $1`,
    [userId]
  );
  return res.rows.length ? res.rows[0].patient_id : null;
}

async function listMedications(pg, patientId) {
  const res = await pg.query(
    `SELECT pm.drug_id, pm.product_id, d.drug_name, p.brand, pm.combination_name AS name, pm.label,
            d.generic_name, d.class_atc, d.class_name, pm.note, pm.added_at,
            CASE WHEN pm.product_id IS NOT NULL
                   THEN (SELECT array_agg(d2.drug_name::text ORDER BY d2.drug_name)
                           FROM medguard.product_ingredients pi
                           JOIN medguard.drugs d2 ON d2.drug_id = pi.drug_id
                          WHERE pi.product_id = pm.product_id)
                 -- A combination name's ingredients come through the list, and are none once
                 -- the name has left it: its check then reports it not in the reference data.
                 WHEN pm.combination_name IS NOT NULL
                   THEN COALESCE((SELECT array_agg(d2.drug_name::text ORDER BY d2.drug_name)
                                    FROM medguard.combination_names c
                                    JOIN medguard.drugs d2
                                      ON d2.drug_id = ANY(string_to_array(c.ingredient_key, '+')::int[])
                                   WHERE c.name = pm.combination_name), '{}')
                 ELSE ARRAY[d.drug_name::text]
            END AS ingredients
       FROM medguard.patient_medications pm
       LEFT JOIN medguard.drugs d ON d.drug_id = pm.drug_id
       LEFT JOIN medguard.products p ON p.product_id = pm.product_id
      WHERE pm.patient_id = $1
      ORDER BY pm.added_at DESC, COALESCE(d.drug_name, p.brand, pm.combination_name)`,
    [patientId]
  );
  const kindOf = (r) => (r.product_id != null ? 'product' : r.name != null ? 'combination' : 'drug');
  return res.rows.map((r) => ({ kind: kindOf(r), ...r }));
}

// An unresolved or ambiguous name is reported, never stored. `label` must be one of the entry's own
// names, else badLabel.
async function addMedication(pg, patientId, { drug = null, productId = null, label = null } = {}) {
  const name = String(drug ?? '').trim();
  const asked = label == null ? null : String(label).trim() || null;
  if (!name && productId == null) return { added: null, unresolved: null, limit: null };

  // shortcut: two adds sent at the same moment at 24 can both pass, leaving 26; harmless, since
  // checkInteractions() refuses over 60 ingredients itself. Lock the patients row if it ever matters.
  const { rows: [{ n }] } = await pg.query(
    'SELECT count(*)::int AS n FROM medguard.patient_medications WHERE patient_id = $1',
    [patientId]
  );
  if (n >= MAX_SHELF) return { added: null, unresolved: null, limit: MAX_SHELF };

  const { entries, ambiguous } = await resolveEntries(
    pg, productId != null ? { productIds: [productId] } : { names: [name] }
  );
  if (ambiguous.length) return { added: null, unresolved: null, limit: null, ambiguous: ambiguous[0] };
  const [entry] = entries;
  if (!entry) return { added: null, unresolved: name || `#${productId}`, limit: null };

  // Adding the same medicine twice is not a failure; another of its names renames it.
  if (entry.kind === 'combination') {
    if (asked && asked.toLowerCase() !== entry.name.toLowerCase()) {
      return { added: null, unresolved: null, limit: null, badLabel: asked };
    }
    await pg.query(
      `INSERT INTO medguard.patient_medications (patient_id, combination_name, label)
            VALUES ($1, $2, $2)
       ON CONFLICT (patient_id, lower(combination_name)) DO UPDATE SET label = EXCLUDED.label`,
      [patientId, entry.name]
    );
    return {
      added: { kind: 'combination', name: entry.name, ingredients: entry.ingredients.map((i) => i.drugName) },
      unresolved: null,
      limit: null,
    };
  }
  if (entry.kind === 'product') {
    if (asked && asked.toLowerCase() !== entry.name.toLowerCase()) {
      return { added: null, unresolved: null, limit: null, badLabel: asked };
    }
    await pg.query(
      `INSERT INTO medguard.patient_medications (patient_id, product_id, label)
            VALUES ($1, $2, $3)
       ON CONFLICT (patient_id, product_id) DO UPDATE SET label = EXCLUDED.label`,
      [patientId, entry.productId, entry.name]
    );
    return {
      added: {
        kind: 'product', product_id: entry.productId, brand: entry.name,
        ingredients: entry.ingredients.map((i) => i.drugName),
      },
      unresolved: null,
      limit: null,
    };
  }

  const drugId = entry.ingredients[0].drugId;
  if (asked) {
    const { rows: [named] } = await pg.query(
      `SELECT ${drugNameMatches('d', 'lower($2)')} AS ok FROM medguard.drugs d WHERE d.drug_id = $1`,
      [drugId, asked]
    );
    if (!named?.ok) return { added: null, unresolved: null, limit: null, badLabel: asked };
  }
  await pg.query(
    `INSERT INTO medguard.patient_medications (patient_id, drug_id, label)
          VALUES ($1, $2, $3)
     ON CONFLICT (patient_id, drug_id) DO UPDATE SET label = EXCLUDED.label`,
    [patientId, drugId, asked]
  );
  return { added: { kind: 'drug', drug_id: drugId, drug_name: entry.name }, unresolved: null, limit: null };
}

async function removeMedication(pg, patientId, { drugId = null, productId = null, combinationName = null } = {}) {
  const [column, value] = combinationName != null
    ? ['lower(combination_name)', String(combinationName).trim().toLowerCase()]
    : productId != null ? ['product_id', productId] : ['drug_id', drugId];
  const res = await pg.query(
    `DELETE FROM medguard.patient_medications
           WHERE patient_id = $1 AND ${column} = $2
       RETURNING patient_medication_id`,
    [patientId, value]
  );
  return res.rowCount > 0;
}

// `decided_at` is stamped only by the administrator's decision.
async function getPharmacistApplication(pg, userId) {
  const res = await pg.query(
    `SELECT full_name, licence_no, institution, status, created_at, profession, decision_reason, decided_at
       FROM medguard.pharmacists
      WHERE user_id = $1`,
    [userId]
  );
  return res.rows.length ? res.rows[0] : null;
}

// Only ever writes PENDING. A re-application keeps the decision, so a decided person never reaches
// the domain path.
async function applyForPharmacist(pg, userId, { fullName, licenceNo, institution = null, profession }) {
  const res = await pg.query(
    `INSERT INTO medguard.pharmacists (user_id, full_name, licence_no, institution, profession, status)
          VALUES ($1, $2, $3, $4, $5, 'pending')
     ON CONFLICT (user_id) DO UPDATE
            SET full_name = EXCLUDED.full_name,
                licence_no = EXCLUDED.licence_no,
                institution = EXCLUDED.institution,
                profession = EXCLUDED.profession,
                status = 'pending'
                -- decided_by, decided_at and decision_reason are kept: the administrator
                -- sees the earlier decision beside the new application (final review,
                -- 2026-10-27), and /api/auth/me shows the reason only while rejected.
          WHERE medguard.pharmacists.status <> 'approved'
      RETURNING status`,
    [userId, fullName, licenceNo, institution || null, profession]
  );
  return res.rows.length ? res.rows[0].status : 'approved';
}

// All of an account's rows cascade from app_users.
async function deleteAccount(pg, userId) {
  const res = await pg.query(
    `DELETE FROM medguard.app_users WHERE user_id = $1 RETURNING user_id`,
    [userId]
  );
  return res.rowCount > 0;
}

// SHA-256 of the lowered email without its +tag, never the address itself.
const emailFingerprint = (email) => {
  const [local, ...rest] = String(email).trim().toLowerCase().split('@');
  const mailbox = `${local.split('+')[0]}@${rest.join('@')}`;
  return crypto.createHash('sha256').update(mailbox).digest('hex');
};

async function blockDomainApproval(pg, email, decidedBy = null) {
  if (!email) return;
  await pg.query(
    `INSERT INTO medguard.domain_blocks (email_sha256, decided_by) VALUES ($1, $2)
     ON CONFLICT (email_sha256) DO UPDATE SET decided_by = EXCLUDED.decided_by, decided_at = NOW()`,
    [emailFingerprint(email), decidedBy]
  );
}

async function unblockDomainApproval(pg, email) {
  if (!email) return;
  await pg.query('DELETE FROM medguard.domain_blocks WHERE email_sha256 = $1', [emailFingerprint(email)]);
}

export {
  MAX_SHELF,
  blockDomainApproval,
  unblockDomainApproval,
  getOrProvisionUser,
  getPatientId,
  getPharmacistApplication,
  applyForPharmacist,
  listMedications,
  addMedication,
  removeMedication,
  deleteAccount,
};
