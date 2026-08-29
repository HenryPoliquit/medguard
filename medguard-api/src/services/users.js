// Accounts and the medicine shelf. This is the ONLY service that writes.
//
// Everything else in src/services/ is a read against reference data imported from
// DDInter. These functions own the one part of the database that is not
// regenerable: a person's account and the medicines they have recorded. That is
// health data about an identified individual, which is why deleteAccount() exists
// and why the database now needs backups.
//
// Same contract as the other services: first argument is `pg`, no imported pool, all
// SQL lives here, and only the REST routes call it in process.

// Tier rule, in one place.
//
// A verified email on an allowlisted domain gets `pharmacist`; everything else is
// `patient`. Two things about that are load-bearing:
//
//   - `email_verified` is not decoration. Without it anyone could type an
//     institutional address at signup and promote themselves, which is the whole
//     access-control problem this design exists to solve.
//   - It keys on the verified DOMAIN, not the sign-in provider. A pharmacist whose
//     institutional mail is Google Workspace is not less trustworthy for having used
//     the Google button, and one rule is easier to reason about than two.
//
// The allowlist is a table (medguard.pharmacist_domains) rather than an env var, so a
// domain is added with one INSERT and no redeploy.
async function roleFor(pg, { email, emailVerified }) {
  if (!emailVerified || !email) return { role: 'patient', institution: null };
  const domain = String(email).toLowerCase().split('@').pop();
  if (!domain) return { role: 'patient', institution: null };
  const res = await pg.query(
    `SELECT institution
       FROM medguard.pharmacist_domains
      WHERE domain = $1`,
    [domain]
  );
  if (!res.rows.length) return { role: 'patient', institution: null };
  return { role: 'pharmacist', institution: res.rows[0].institution || domain };
}

// Look up the account for a verified Firebase token, creating it on first sight.
//
// Provisioning is just-in-time because there is no separate registration call to
// forget: any authenticated request is enough to establish the account. The role is
// re-evaluated on every call, so adding a domain to the allowlist promotes existing
// accounts on their next request without a redeploy or a migration.
//
// Runs in a transaction — the app_users row and its patients/pharmacists child must
// appear together or not at all. This is the first transaction in the codebase; there
// is no helper, so it uses the pool directly.
async function getOrProvisionUser(pg, claims) {
  const { uid, email = null, emailVerified = false } = claims;
  if (!uid) throw new Error('getOrProvisionUser requires a uid');

  const { role, institution } = await roleFor(pg, { email, emailVerified });
  const client = await pg.pool.connect();
  try {
    await client.query('BEGIN');

    // Upsert on the Firebase uid. `role` is recomputed above, so a promotion lands
    // here too. Email can change on the Firebase side; keep it in step.
    const upsert = await client.query(
      `INSERT INTO medguard.app_users (firebase_uid, email, role, last_seen_at)
            VALUES ($1, $2, $3, NOW())
       ON CONFLICT (firebase_uid) DO UPDATE
              SET email = EXCLUDED.email,
                  role = EXCLUDED.role,
                  last_seen_at = NOW()
         RETURNING user_id, firebase_uid, email, role, created_at`,
      [uid, email || '', role]
    );
    const user = upsert.rows[0];

    // The profile row for the tier. A user who is promoted keeps their old profile
    // row rather than losing it — the tables are additive, and dropping the patient
    // row would silently delete their medicine list along with it.
    if (role === 'pharmacist') {
      await client.query(
        `INSERT INTO medguard.pharmacists (user_id, institution)
              VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET institution = EXCLUDED.institution`,
        [user.user_id, institution]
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

// The patient row for an account, or null. Separate from provisioning because a
// pharmacist has no patient row and asking for one is not an error.
async function getPatientId(pg, userId) {
  const res = await pg.query(
    `SELECT patient_id FROM medguard.patients WHERE user_id = $1`,
    [userId]
  );
  return res.rows.length ? res.rows[0].patient_id : null;
}

// A patient's recorded medicines, newest first.
//
// Returns canonical drug names alongside the ids, because the names are what
// checkInteractions() takes and what the UI shows.
async function listMedications(pg, patientId) {
  const res = await pg.query(
    `SELECT pm.drug_id, d.drug_name, d.generic_name, d.class_atc, d.class_name,
            pm.note, pm.added_at
       FROM medguard.patient_medications pm
       JOIN medguard.drugs d ON d.drug_id = pm.drug_id
      WHERE pm.patient_id = $1
      ORDER BY pm.added_at DESC, d.drug_name`,
    [patientId]
  );
  return res.rows;
}

// Record a medicine by name.
//
// Resolution matches the same four columns every other lookup does (name, generic,
// brand, alias) so a brand or an INN works here exactly as it does in /check. An
// unresolved name is REPORTED, never stored as free text and never silently dropped:
// a shelf containing a drug the reference data has never heard of would produce an
// interaction check that looks complete and is not.
async function addMedication(pg, patientId, drugName) {
  const name = String(drugName || '').trim();
  if (!name) return { added: null, unresolved: null };

  const found = await pg.query(
    `SELECT drug_id, drug_name
       FROM medguard.drugs
      WHERE lower(drug_name) = lower($1)
         OR lower(generic_name) = lower($1)
         OR EXISTS (SELECT 1 FROM unnest(brand_names) b WHERE lower(b) = lower($1))
         OR EXISTS (SELECT 1 FROM unnest(alt_names) a WHERE lower(a) = lower($1))
      LIMIT 1`,
    [name]
  );
  if (!found.rows.length) return { added: null, unresolved: name };

  const drug = found.rows[0];
  // Adding the same medicine twice is a no-op, not a failure: the shelf ends up in
  // the state the caller asked for either way.
  await pg.query(
    `INSERT INTO medguard.patient_medications (patient_id, drug_id)
          VALUES ($1, $2)
     ON CONFLICT (patient_id, drug_id) DO NOTHING`,
    [patientId, drug.drug_id]
  );
  return { added: drug, unresolved: null };
}

async function removeMedication(pg, patientId, drugId) {
  const res = await pg.query(
    `DELETE FROM medguard.patient_medications
           WHERE patient_id = $1 AND drug_id = $2
       RETURNING drug_id`,
    [patientId, drugId]
  );
  return res.rowCount > 0;
}

// Erase an account and everything hanging off it.
//
// Storing health data creates a duty to delete it on request, so this is a required
// part of the feature rather than an extra. One DELETE is enough: patients,
// pharmacists and patient_medications all cascade from app_users.
async function deleteAccount(pg, userId) {
  const res = await pg.query(
    `DELETE FROM medguard.app_users WHERE user_id = $1 RETURNING user_id`,
    [userId]
  );
  return res.rowCount > 0;
}

export {
  getOrProvisionUser,
  getPatientId,
  listMedications,
  addMedication,
  removeMedication,
  deleteAccount,
};
