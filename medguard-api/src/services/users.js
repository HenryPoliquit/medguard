import { nameMatches } from './nameMatch.js';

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

// Firebase spells the provider `firebase.sign_in_provider` in a decoded ID token.
// 'password' is email/password; Google sign-in is 'google.com'.
const PHARMACIST_SIGN_IN_PROVIDER = 'password';

// Matches the cap on POST /api/interactions/check and the MCP regimen tool, and for the
// same reason: checkInteractions() resolves and cross-checks in ANY($1) arrays that must
// not be handed an unbounded list. GET /api/me/medications/check feeds the whole shelf
// into exactly that function, so the ceiling has to live where the shelf grows.
// Far above any real medicine list.
const MAX_SHELF = 25;

// Tier rule, in one place.
//
// An account is a pharmacist when EITHER of these holds:
//
//   1. it has an APPROVED pharmacists record — a human read the PRC licence number
//      against the roster and approved it (db/approve-pharmacist.js); or
//   2. its VERIFIED email sits on a domain in medguard.pharmacist_domains, which
//      auto-approves and exists as a fast path for hospitals and universities.
//
// Approval is the primary route, not the fallback. Most pharmacists have no
// institutional email — community and retail staff use personal addresses — so a
// domain allowlist on its own would grant the tier to almost nobody real, and
// allowlisting a public mail provider to compensate would be the same as having no
// control at all. There is no public API to verify a PRC licence, so a person does it.
//
// `email_verified` gates the domain path and is not decoration: without it anyone
// could type an institutional address at signup and promote themselves.
//
// The account must ALSO be signed in with email and password. Google sign-in is the
// general-public route and can never hold the professional tier, however the account
// was approved. This is a product rule rather than a security one — approving a PRC
// licence is what establishes who someone is, and which button they pressed does not
// change that — so it is enforced in one place and stated plainly rather than dressed
// up as a safety measure. The cost is real: a pharmacist whose work mail is Google
// Workspace needs a separate password account.
//
// Fail-closed: an absent provider is not 'password', so it grants nothing.
async function roleFor(pg, { uid, email, emailVerified, signInProvider }) {
  if (signInProvider !== PHARMACIST_SIGN_IN_PROVIDER) {
    return { role: 'patient', institution: null, autoApproved: false };
  }

  // An approved record wins outright, and is checked first so that a later email
  // change can never quietly revoke a decision someone made about a named licence.
  const approved = await pg.query(
    `SELECT ph.institution
       FROM medguard.pharmacists ph
       JOIN medguard.app_users u ON u.user_id = ph.user_id
      WHERE u.firebase_uid = $1 AND ph.status = 'approved'`,
    [uid]
  );
  if (approved.rows.length) {
    return { role: 'pharmacist', institution: approved.rows[0].institution, autoApproved: false };
  }

  if (!emailVerified || !email) return { role: 'patient', institution: null, autoApproved: false };
  const domain = String(email).toLowerCase().split('@').pop();
  if (!domain) return { role: 'patient', institution: null, autoApproved: false };
  const res = await pg.query(
    `SELECT institution
       FROM medguard.pharmacist_domains
      WHERE domain = $1`,
    [domain]
  );
  if (!res.rows.length) return { role: 'patient', institution: null, autoApproved: false };
  return { role: 'pharmacist', institution: res.rows[0].institution || domain, autoApproved: true };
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
  const { uid, email = null, emailVerified = false, signInProvider = null } = claims;
  if (!uid) throw new Error('getOrProvisionUser requires a uid');

  const { role, institution } = await roleFor(pg, { uid, email, emailVerified, signInProvider });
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
      // A domain match auto-approves. An already-approved record just has its
      // institution refreshed; `status` is never downgraded here, because demoting
      // someone is a decision, not a side effect of them signing in.
      await client.query(
        `INSERT INTO medguard.pharmacists (user_id, institution, status)
              VALUES ($1, $2, 'approved')
         ON CONFLICT (user_id) DO UPDATE
                SET institution = COALESCE(EXCLUDED.institution, medguard.pharmacists.institution),
                    status = 'approved'`,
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
    `SELECT pm.drug_id, d.drug_name, pm.label, d.generic_name, d.class_atc, d.class_name,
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
//
// `label` is the name the patient picked it by (Panadol). It is stored only if it names
// this same drug, through the same nameMatches every lookup uses, so the shelf still holds
// nothing but names the reference data already has. Anything else is refused as
// `badLabel` and nothing is stored.
async function addMedication(pg, patientId, drugName, label = null) {
  const name = String(drugName || '').trim();
  const asked = label == null ? null : String(label).trim() || null;
  if (!name) return { added: null, unresolved: null, limit: null };

  const { rows: [{ n }] } = await pg.query(
    'SELECT count(*)::int AS n FROM medguard.patient_medications WHERE patient_id = $1',
    [patientId]
  );
  if (n >= MAX_SHELF) return { added: null, unresolved: null, limit: MAX_SHELF };

  const found = await pg.query(
    `SELECT d.drug_id, d.drug_name, ${nameMatches('d', 'lower($2)')} AS label_ok
       FROM medguard.drugs d
      WHERE ${nameMatches('d', 'lower($1)')}
      LIMIT 1`,
    [name, asked]
  );
  if (!found.rows.length) return { added: null, unresolved: name, limit: null };

  const { label_ok: labelOk, ...drug } = found.rows[0];
  if (asked && !labelOk) return { added: null, unresolved: null, limit: null, badLabel: asked };

  // Adding the same medicine twice is not a failure: the shelf ends up in the state the
  // caller asked for, so a second add by another of its names renames it.
  await pg.query(
    `INSERT INTO medguard.patient_medications (patient_id, drug_id, label)
          VALUES ($1, $2, $3)
     ON CONFLICT (patient_id, drug_id) DO UPDATE SET label = EXCLUDED.label`,
    [patientId, drug.drug_id, asked]
  );
  return { added: drug, unresolved: null, limit: null };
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

// The pharmacist application on this account, or null. `status` is what the UI shows:
// null means "never applied", 'pending' means waiting on a human, 'approved' means the
// tier is granted.
async function getPharmacistApplication(pg, userId) {
  const res = await pg.query(
    `SELECT full_name, licence_no, institution, status, created_at
       FROM medguard.pharmacists
      WHERE user_id = $1`,
    [userId]
  );
  return res.rows.length ? res.rows[0] : null;
}

// Apply for the pharmacist tier.
//
// This only ever writes a PENDING record. It cannot grant the tier — a licence number
// is a claim until a person checks it against the PRC roster, and a route that let the
// applicant set their own status would be self-assertion wearing a form. Approval is
// db/approve-pharmacist.js.
//
// Re-applying updates the details rather than creating a second record, and an
// already-approved account is left alone.
async function applyForPharmacist(pg, userId, { fullName, licenceNo, institution = null }) {
  const res = await pg.query(
    `INSERT INTO medguard.pharmacists (user_id, full_name, licence_no, institution, status)
          VALUES ($1, $2, $3, $4, 'pending')
     ON CONFLICT (user_id) DO UPDATE
            SET full_name = EXCLUDED.full_name,
                licence_no = EXCLUDED.licence_no,
                institution = EXCLUDED.institution
          WHERE medguard.pharmacists.status <> 'approved'
      RETURNING status`,
    [userId, fullName, licenceNo, institution]
  );
  // No row back means the WHERE blocked it: already approved, nothing to do.
  return res.rows.length ? res.rows[0].status : 'approved';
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
  MAX_SHELF,
  getOrProvisionUser,
  getPatientId,
  getPharmacistApplication,
  applyForPharmacist,
  listMedications,
  addMedication,
  removeMedication,
  deleteAccount,
};
