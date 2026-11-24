import crypto from 'node:crypto';
import { drugNameMatches } from './nameMatch.js';
import { resolveEntries } from './resolve.js';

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
//   2. its VERIFIED email sits on a PUBLISHED domain in medguard.pharmacist_domains,
//      which auto-approves and exists as a fast path for hospitals and universities. A
//      draft or an unpublished domain grants nothing (docs/audit/2026-11-06-email-domains-spec.md),
//      and the approval it writes is marked with the domain (pharmacists.via_domain), so
//      unpublishing it takes back exactly what it gave.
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
  // The administrator's decision outranks a work-email domain (owner, 2026-10-27), and stays
  // theirs: a rejected or revoked row, and one the administrator decided and its owner has since
  // re-applied with (decided_at survives a re-application), is read before the domain check, so
  // the domain approves only people nobody has decided about (security review, 2026-10-27).
  if (row && (row.status === 'rejected' || row.decided_at != null)) {
    return { role: 'patient', institution: null, autoApproved: false };
  }

  if (!emailVerified || !email) return { role: 'patient', institution: null, autoApproved: false };
  // A person the administrator rejected or revoked stays blocked from domain approval even after
  // deleting the account and signing up again (domain_blocks, kept apart from the account).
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

  const tier = await roleFor(pg, { uid, email, emailVerified, signInProvider });
  let { role, institution } = tier;
  let viaDomain = tier.viaDomain ?? null;
  const client = await pg.pool.connect();
  try {
    await client.query('BEGIN');

    // The domain was read as published outside this transaction. Read it again here, FOR SHARE,
    // so a sign-in that lands while it is being unpublished waits for the unpublish and then sees
    // it: otherwise it could approve the person again just after the unpublish took that back.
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

    // Upsert on the Firebase uid. `role` is recomputed above, so a promotion lands
    // here too. Email can change on the Firebase side; keep it in step.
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

    // The profile row for the tier. A user who is promoted keeps their old profile
    // row rather than losing it — the tables are additive, and dropping the patient
    // row would silently delete their medicine list along with it.
    if (role === 'pharmacist') {
      // Only the domain path writes here, and only after the FOR SHARE re-check above. A person
      // already approved reaches roleFor's approved-row branch with no viaDomain and no re-check, so
      // writing for them could put back what an unpublish was taking away at that moment: a fresh
      // approval with no mark, or an approval of an application nobody decided (final review,
      // 2026-11-06). Their row already says what it needs to. `status` is never downgraded here,
      // because demoting someone is a decision, not a side effect of them signing in, and
      // `via_domain` marks the approval the domain gave, so an unpublish can take it back.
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

// The patient row for an account, or null. Separate from provisioning because a
// pharmacist has no patient row and asking for one is not an error.
async function getPatientId(pg, userId) {
  const res = await pg.query(
    `SELECT patient_id FROM medguard.patients WHERE user_id = $1`,
    [userId]
  );
  return res.rows.length ? res.rows[0].patient_id : null;
}

// A patient's recorded medicines, newest first: each a drug (kind 'drug', picked by a
// generic or an alias) or a product (kind 'product', picked by its brand), with the
// ingredients it holds.
//
// Returns canonical drug names and product ids, because those are what
// checkInteractions() takes, and what the UI shows.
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

// Record a medicine, by name or by the product the patient picked.
//
// Resolution is the one every lookup uses (src/services/resolve.js): a drug's own names,
// then product brands. So an INN works here exactly as it does in /check, and a brand
// is saved as its product, combinations included. An unresolved name is REPORTED, never
// stored as free text and never silently dropped: a shelf containing a medicine the
// reference data has never heard of would produce an interaction check that looks complete
// and is not. An ambiguous brand is reported too, with its candidates, and nothing stored.
//
// `label` is the name the patient picked it by, and it is still never free text:
// - for a drug, it is stored only if it is one of that same drug's own names
//   (drugNameMatches), so "Paracetamol" may label Acetaminophen;
// - for a product, it must be the product's own brand, ignoring case, and the brand is what
//   is stored;
// - for a combination name (co-amoxiclav), it must be that name, and the name is what is
//   stored.
// Anything else is refused as `badLabel`, and nothing is stored.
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

  // Adding the same medicine twice is not a failure: the shelf ends up in the state the
  // caller asked for, so a second add by another of its names renames it.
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

// The pharmacist application on this account, or null. `status` is what the UI shows:
// null means "never applied", 'pending' means waiting on a human, 'approved' means the
// tier is granted. `decided_at` is stamped only by the administrator's decision: sending a box
// photo needs one (canSendPhotos).
async function getPharmacistApplication(pg, userId) {
  const res = await pg.query(
    `SELECT full_name, licence_no, institution, status, created_at, profession, decision_reason, decided_at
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
// A rejected applicant may apply again: the new details replace the old, and the application is
// pending once more. The administrator's decision (decided_by, decided_at, decision_reason) is
// kept: a decided person is the administrator's to approve, never a domain's
// (security review, 2026-10-27: clearing it let a revoked person re-apply into the domain path).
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

// The fingerprint a domain block is kept by: SHA-256 of the trimmed, lowered email with any +tag
// dropped from the mailbox (name+x@domain is name@domain to most mail systems, so a block on one
// covers the other: security review, 2026-10-27), never the address itself.
const emailFingerprint = (email) => {
  const [local, ...rest] = String(email).trim().toLowerCase().split('@');
  const mailbox = `${local.split('+')[0]}@${rest.join('@')}`;
  return crypto.createHash('sha256').update(mailbox).digest('hex');
};

// Written by the administrator's reject or revoke, removed by their approval (services/admin.js).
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
