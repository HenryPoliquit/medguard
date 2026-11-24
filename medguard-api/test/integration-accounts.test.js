// Account provisioning and the medicine shelf, against the real database.
//
// Separate from integration.test.js because that file guards on the reference data
// being loaded, and because these are the only tests in the project that WRITE.
// Everything created here uses the ITEST_PREFIX uid namespace and is deleted in
// after(), so a failed run leaves at most a handful of rows behind that the next run
// cleans up.
//
// Skips itself when DB_NAME is unset, exactly like the other integration suite, so
// CI stays database-free.
//
// The code under test runs on the API's own login (DB_USER). Fixtures that stand in for
// an operator (allowlisting a domain, approving a licence) use the admin login
// (DB_ADMIN_USER), because the API login is deliberately unable to do either.
import '../src/config/env.js';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import pg from 'pg';
import { poolConfig, adminPoolConfig } from '../src/config/db.js';
import { checkInteractions } from '../src/services/interactions.js';
import { resolveEntries } from '../src/services/resolve.js';
import { getPublicProfile, searchDrugs } from '../src/services/drugs.js';
import { syncProducts } from '../db/products.js';
import {
  MAX_SHELF,
  getOrProvisionUser,
  getPatientId,
  getPharmacistApplication,
  applyForPharmacist,
  listMedications,
  addMedication,
  removeMedication,
  deleteAccount,
  blockDomainApproval,
  unblockDomainApproval,
} from '../src/services/users.js';
import { reserveChatTurn } from '../src/services/chat.js';
import { listApplications, decide, listDomains, publishDomain, unpublishDomain } from '../src/services/admin.js';
import {
  submitPhoto, listOwnSubmissions, listWaitingSubmissions, approveSubmission, rejectSubmission, privateObjectsOf, canSendPhotos,
  withdrawSubmission, rejectWaitingOf, ACCESS_ENDED_REASON,
} from '../src/services/photoSubmissions.js';
import { spawnSync } from 'node:child_process';

const { Pool } = pg;
const ITEST_PREFIX = 'itest-accounts-';
const ITEST_DOMAIN = 'itest-pharmacy.example';

let pool = null;
let admin = null;
let available = false;
let db = null;
const separateLogins = () => !!process.env.DB_ADMIN_USER && process.env.DB_ADMIN_USER !== process.env.DB_USER;

before(async () => {
  if (!process.env.DB_NAME) return;
  pool = new Pool(poolConfig());
  admin = separateLogins() ? new Pool(adminPoolConfig()) : pool;
  try {
    await pool.query('SELECT 1 FROM medguard.app_users LIMIT 1');
    await pool.query('SELECT 1 FROM medguard.drugs LIMIT 1');
    available = true;
    db = { query: (t, p) => pool.query(t, p), pool };
  } catch {
    available = false;
  }
});

after(async () => {
  if (pool && available) {
    // app_users cascades to patients, pharmacists and patient_medications.
    await admin.query('DELETE FROM medguard.app_users WHERE firebase_uid LIKE $1', [`${ITEST_PREFIX}%`]);
    await admin.query('DELETE FROM medguard.pharmacist_domains WHERE domain = $1', [ITEST_DOMAIN]);
  }
  if (admin && admin !== pool) await admin.end();
  if (pool) await pool.end();
});

const guard = (t) => {
  if (!available) {
    t.skip('no database configured/loaded');
    return false;
  }
  return true;
};

describe('account provisioning', () => {
  test('an unknown account is created as a patient with a profile row', async (t) => {
    if (!guard(t)) return;
    const uid = `${ITEST_PREFIX}plain`;
    const user = await getOrProvisionUser(db, {
      uid, email: 'someone@gmail.com', emailVerified: true, signInProvider: 'password',
    });
    assert.strictEqual(user.role, 'patient');
    assert.ok(await getPatientId(db, user.user_id), 'patient row should exist');
  });

  test('provisioning is idempotent — a second call does not duplicate the account', async (t) => {
    if (!guard(t)) return;
    const uid = `${ITEST_PREFIX}twice`;
    const a = await getOrProvisionUser(db, { uid, email: 'a@gmail.com', emailVerified: true, signInProvider: 'password' });
    const b = await getOrProvisionUser(db, { uid, email: 'a@gmail.com', emailVerified: true, signInProvider: 'password' });
    assert.strictEqual(a.user_id, b.user_id);
    const { rows } = await pool.query(
      'SELECT count(*)::int n FROM medguard.app_users WHERE firebase_uid = $1', [uid]
    );
    assert.strictEqual(rows[0].n, 1);
  });

  // Audit, 2026-11-24: every request rewrote the account row. Now only a change, or an hour, writes it.
  test('a request that changes nothing does not rewrite the account, and an email change does', async (t) => {
    if (!guard(t)) return;
    const uid = `${ITEST_PREFIX}quiet`;
    const claims = { uid, email: 'quiet@gmail.com', emailVerified: true, signInProvider: 'password' };
    const first = await getOrProvisionUser(db, claims);
    const seenAt = async () => (await pool.query(
      'SELECT xmin::text AS v, email FROM medguard.app_users WHERE firebase_uid = $1', [uid])).rows[0];
    const before = await seenAt();
    const again = await getOrProvisionUser(db, claims);
    assert.deepStrictEqual([again.user_id, again.role, again.email], [first.user_id, 'patient', 'quiet@gmail.com']);
    assert.strictEqual((await seenAt()).v, before.v, 'the row was not rewritten');
    await getOrProvisionUser(db, { ...claims, email: 'quiet2@gmail.com' });
    assert.strictEqual((await seenAt()).email, 'quiet2@gmail.com');
  });

  test('an allowlisted domain grants the pharmacist tier', async (t) => {
    if (!guard(t)) return;
    await admin.query(
      `INSERT INTO medguard.pharmacist_domains (domain, institution, status) VALUES ($1, $2, 'published')
       ON CONFLICT (domain) DO UPDATE SET status = 'published'`,
      [ITEST_DOMAIN, 'Integration Test Pharmacy']
    );
    const user = await getOrProvisionUser(db, {
      uid: `${ITEST_PREFIX}pharm`, email: `dispenser@${ITEST_DOMAIN}`, emailVerified: true, signInProvider: 'password',
    });
    assert.strictEqual(user.role, 'pharmacist');
    const { rows } = await pool.query(
      'SELECT institution FROM medguard.pharmacists WHERE user_id = $1', [user.user_id]
    );
    assert.strictEqual(rows[0].institution, 'Integration Test Pharmacy');
  });

  test('AN UNVERIFIED EMAIL ON AN ALLOWLISTED DOMAIN IS STILL A PATIENT', async (t) => {
    // The load-bearing test in this file. Without the email_verified requirement,
    // anyone could type an institutional address at signup and promote themselves,
    // which is the entire access-control problem this design exists to solve.
    if (!guard(t)) return;
    await admin.query(
      `INSERT INTO medguard.pharmacist_domains (domain, status) VALUES ($1, 'published')
       ON CONFLICT (domain) DO UPDATE SET status = 'published'`, [ITEST_DOMAIN]
    );
    const user = await getOrProvisionUser(db, {
      uid: `${ITEST_PREFIX}unverified`, email: `liar@${ITEST_DOMAIN}`, emailVerified: false, signInProvider: 'password',
    });
    assert.strictEqual(user.role, 'patient');
  });

  test('adding a domain promotes an existing account on its next request', async (t) => {
    if (!guard(t)) return;
    const uid = `${ITEST_PREFIX}promote`;
    const email = 'later@promote-me.example';
    const before = await getOrProvisionUser(db, { uid, email, emailVerified: true, signInProvider: 'password' });
    assert.strictEqual(before.role, 'patient');

    await admin.query(
      `INSERT INTO medguard.pharmacist_domains (domain, status) VALUES ('promote-me.example', 'published')
       ON CONFLICT (domain) DO UPDATE SET status = 'published'`
    );
    try {
      const after2 = await getOrProvisionUser(db, { uid, email, emailVerified: true, signInProvider: 'password' });
      assert.strictEqual(after2.role, 'pharmacist', 'no redeploy needed to promote');
    } finally {
      await admin.query("DELETE FROM medguard.pharmacist_domains WHERE domain = 'promote-me.example'");
    }
  });
});

// Email domains from the website (docs/audit/2026-11-06-email-domains-spec.md): only a published
// domain grants access, and the role rule marks each approval it grants with that domain, so an
// unpublish can take back exactly those.
describe('published domains and the mark', () => {
  const publish = (domain, status = 'published') => admin.query(
    `INSERT INTO medguard.pharmacist_domains (domain, status) VALUES ($1, $2)
     ON CONFLICT (domain) DO UPDATE SET status = EXCLUDED.status`, [domain, status]);
  const markOf = async (userId) => (await pool.query(
    'SELECT via_domain, status FROM medguard.pharmacists WHERE user_id = $1', [userId])).rows[0];

  test('a draft or an unpublished domain grants nothing; a published one does', async (t) => {
    if (!guard(t)) return;
    const domain = 'itest-states.example';
    const claims = { uid: `${ITEST_PREFIX}states`, email: `x@${domain}`, emailVerified: true, signInProvider: 'password' };
    try {
      await publish(domain, 'draft');
      assert.strictEqual((await getOrProvisionUser(db, claims)).role, 'patient', 'draft');
      await publish(domain, 'unpublished');
      assert.strictEqual((await getOrProvisionUser(db, claims)).role, 'patient', 'unpublished');
      await publish(domain, 'published');
      assert.strictEqual((await getOrProvisionUser(db, claims)).role, 'pharmacist', 'published');
    } finally {
      await admin.query('DELETE FROM medguard.pharmacist_domains WHERE domain = $1', [domain]);
    }
  });

  test('a domain approval is marked with its domain, and keeps the mark on later sign-ins', async (t) => {
    if (!guard(t)) return;
    await publish(ITEST_DOMAIN);
    const claims = { uid: `${ITEST_PREFIX}marked`, email: `marked@${ITEST_DOMAIN}`, emailVerified: true, signInProvider: 'password' };
    const first = await getOrProvisionUser(db, claims);
    assert.deepStrictEqual(await markOf(first.user_id), { via_domain: ITEST_DOMAIN, status: 'approved' });
    await getOrProvisionUser(db, claims);
    assert.deepStrictEqual(await markOf(first.user_id), { via_domain: ITEST_DOMAIN, status: 'approved' }, 'a later sign-in keeps the mark');
  });

  test('a person approved through an application is never marked', async (t) => {
    if (!guard(t)) return;
    await publish(ITEST_DOMAIN);
    const claims = { uid: `${ITEST_PREFIX}human`, email: `human@${ITEST_DOMAIN}`, emailVerified: false, signInProvider: 'password' };
    const user = await getOrProvisionUser(db, claims);
    await applyForPharmacist(db, user.user_id, { fullName: 'H', licenceNo: '77', profession: 'nurse' });
    await decide(db, { userId: user.user_id, decision: 'approve', adminUid: 'itest-admin' });
    assert.strictEqual((await getOrProvisionUser(db, { ...claims, emailVerified: true })).role, 'pharmacist');
    assert.strictEqual((await markOf(user.user_id)).via_domain, null);
  });

  test("an email whose domain is in capitals gets the domain's access and its mark", async (t) => {
    if (!guard(t)) return;
    await publish(ITEST_DOMAIN);
    const user = await getOrProvisionUser(db, {
      uid: `${ITEST_PREFIX}capitals`, email: `Disp@${ITEST_DOMAIN.toUpperCase()}`, emailVerified: true, signInProvider: 'password',
    });
    assert.strictEqual(user.role, 'pharmacist');
    assert.strictEqual((await markOf(user.user_id)).via_domain, ITEST_DOMAIN);
  });

  // A sign-in that reads the domain as published just before an unpublish commits must not approve
  // the person after it: the provisioning transaction checks the domain again, FOR SHARE, and waits.
  test('a sign-in during an unpublish does not approve again', async (t) => {
    if (!guard(t)) return;
    const domain = 'itest-race.example';
    await publish(domain);
    const holder = await admin.connect();
    try {
      await holder.query('BEGIN');
      await holder.query("UPDATE medguard.pharmacist_domains SET status = 'unpublished' WHERE domain = $1", [domain]);
      let settled = false;
      const signIn = getOrProvisionUser(db, {
        uid: `${ITEST_PREFIX}race`, email: `race@${domain}`, emailVerified: true, signInProvider: 'password',
      }).finally(() => { settled = true; });
      await new Promise((r) => setTimeout(r, 200));
      assert.strictEqual(settled, false, 'the sign-in waits for the unpublish');
      await holder.query('COMMIT');
      const user = await signIn;
      assert.strictEqual(user.role, 'patient');
      assert.strictEqual(await markOf(user.user_id), undefined, 'no approval was written');
    } finally {
      // Never hand the connection back mid-transaction: a later test would borrow it and its writes
      // would stay invisible to everyone else. After a COMMIT this ROLLBACK is a no-op.
      await holder.query('ROLLBACK').catch(() => {});
      holder.release();
      await admin.query('DELETE FROM medguard.pharmacist_domains WHERE domain = $1', [domain]);
    }
  });
});

// Unpublishing takes back exactly what the domain gave (docs/audit/2026-11-06-email-domains-spec.md):
// a person the administrator approved keeps access, and so does an approval with a licence and no
// decision date, which may be a human one from before decided_at existed.
describe('unpublishing a domain', () => {
  const DOMAIN = 'itest-unpub.example';
  const claims = (name, emailVerified = true, email = `${name}@${DOMAIN}`) => ({
    uid: `${ITEST_PREFIX}unpub-${name}`, email, emailVerified, signInProvider: 'password',
  });
  const rowOf = async (userId) => (await pool.query(
    'SELECT status, licence_no, via_domain FROM medguard.pharmacists WHERE user_id = $1', [userId])).rows[0];

  test('unpublish takes back only the approvals that came through that domain, and a republish gives them back', async (t) => {
    if (!guard(t)) return;
    const { rows: [{ domain_id: id }] } = await admin.query(
      `INSERT INTO medguard.pharmacist_domains (domain, status) VALUES ($1, 'published')
       ON CONFLICT (domain) DO UPDATE SET status = 'published' RETURNING domain_id`, [DOMAIN]);
    try {
      // (a) approved by the administrator through an application.
      const a = await getOrProvisionUser(db, claims('a', false));
      await applyForPharmacist(db, a.user_id, { fullName: 'A', licenceNo: '101', profession: 'doctor' });
      await decide(db, { userId: a.user_id, decision: 'approve', adminUid: 'itest-admin' });
      await getOrProvisionUser(db, claims('a'));
      // (b) approved by the domain, with no application.
      const b = await getOrProvisionUser(db, claims('b'));
      // (c) applied with a licence, then approved by the domain.
      const c = await getOrProvisionUser(db, claims('c', false));
      await applyForPharmacist(db, c.user_id, { fullName: 'C', licenceNo: '303', profession: 'nurse' });
      await getOrProvisionUser(db, claims('c'));
      // (d) the shape of an approval made from the command line before 2026-10-27.
      const d = await getOrProvisionUser(db, claims('d', false));
      await applyForPharmacist(db, d.user_id, { fullName: 'D', licenceNo: '404', profession: 'pharmacist' });
      await admin.query("UPDATE medguard.pharmacists SET status = 'approved' WHERE user_id = $1", [d.user_id]);
      await getOrProvisionUser(db, claims('d'));
      assert.deepStrictEqual((await rowOf(b.user_id)).via_domain, DOMAIN);
      assert.deepStrictEqual((await rowOf(c.user_id)).via_domain, DOMAIN);

      const result = await unpublishDomain(db, id, 'itest-admin');
      assert.strictEqual(result.status, 'unpublished');
      assert.strictEqual(result.removed, 1);
      assert.strictEqual(result.pending, 1);

      assert.strictEqual((await rowOf(a.user_id)).status, 'approved', "the administrator's approval stands");
      assert.strictEqual(await rowOf(b.user_id), undefined, 'the domain-only approval is gone');
      assert.deepStrictEqual(await rowOf(c.user_id), { status: 'pending', licence_no: '303', via_domain: null });
      assert.strictEqual((await rowOf(d.user_id)).status, 'approved', 'an ambiguous approval is never taken back');
      assert.strictEqual((await getOrProvisionUser(db, claims('b'))).role, 'patient');

      await publishDomain(db, id, 'itest-admin');
      assert.strictEqual((await getOrProvisionUser(db, claims('b'))).role, 'pharmacist', 'a republish approves them again');
    } finally {
      await admin.query('DELETE FROM medguard.pharmacist_domains WHERE domain = $1', [DOMAIN]);
    }
  });

  // Final review, 2026-11-06: a person who already holds a domain approval goes through roleFor's
  // approved-row branch, with no re-check of the domain. If their sign-in lands while an unpublish is
  // taking that approval back, it must not write it again: not a fresh approval for someone with no
  // application, and not an approval of an application nobody decided.
  test('a returning sign-in during an unpublish does not approve them again', async (t) => {
    if (!guard(t)) return;
    const raced = 'itest-unpub-race.example';
    const at = (name, emailVerified = true) => claims(name, emailVerified, `${name}@${raced}`);
    const { rows: [{ domain_id: id }] } = await admin.query(
      `INSERT INTO medguard.pharmacist_domains (domain, status) VALUES ($1, 'published')
       ON CONFLICT (domain) DO UPDATE SET status = 'published' RETURNING domain_id`, [raced]);
    const holder = await admin.connect();
    try {
      const b = await getOrProvisionUser(db, at('rb'));
      const c = await getOrProvisionUser(db, at('rc', false));
      await applyForPharmacist(db, c.user_id, { fullName: 'C', licenceNo: '505', profession: 'nurse' });
      await getOrProvisionUser(db, at('rc'));
      assert.strictEqual((await rowOf(b.user_id)).via_domain, raced);
      assert.strictEqual((await rowOf(c.user_id)).status, 'approved');

      // unpublishDomain's three statements, held open.
      await holder.query('BEGIN');
      await holder.query("UPDATE medguard.pharmacist_domains SET status = 'unpublished' WHERE domain_id = $1", [id]);
      await holder.query(
        `UPDATE medguard.pharmacists SET status = 'pending', via_domain = NULL
          WHERE via_domain = $1 AND status = 'approved' AND decided_at IS NULL AND licence_no IS NOT NULL`, [raced]);
      await holder.query(
        `DELETE FROM medguard.pharmacists
          WHERE via_domain = $1 AND status = 'approved' AND decided_at IS NULL AND licence_no IS NULL`, [raced]);
      const signIns = Promise.all([getOrProvisionUser(db, at('rb')), getOrProvisionUser(db, at('rc'))]);
      await new Promise((r) => setTimeout(r, 200));
      await holder.query('COMMIT');
      await signIns;

      assert.strictEqual(await rowOf(b.user_id), undefined, 'no fresh approval for someone with no application');
      assert.deepStrictEqual(await rowOf(c.user_id), { status: 'pending', licence_no: '505', via_domain: null },
        'the application waits again, undecided');
      assert.strictEqual((await getOrProvisionUser(db, at('rb'))).role, 'patient');
      assert.strictEqual((await getOrProvisionUser(db, at('rc'))).role, 'patient');
    } finally {
      await holder.query('ROLLBACK').catch(() => {});
      holder.release();
      await admin.query('DELETE FROM medguard.pharmacist_domains WHERE domain = $1', [raced]);
    }
  });

  test('the counts match what a dialog promises', async (t) => {
    if (!guard(t)) return;
    // A domain of its own: the test above leaves its accounts on DOMAIN until the file's clean-up.
    const counted = 'itest-count.example';
    await admin.query(
      `INSERT INTO medguard.pharmacist_domains (domain, status) VALUES ($1, 'published')
       ON CONFLICT (domain) DO UPDATE SET status = 'published'`, [counted]);
    try {
      await getOrProvisionUser(db, claims('count1', true, `count1@${counted}`));
      await getOrProvisionUser(db, claims('count2', true, `Count2@${counted.toUpperCase()}`));
      await getOrProvisionUser(db, claims('count3', false, `count3@${counted}`));
      const row = (await listDomains(db)).find((r) => r.domain === counted);
      assert.strictEqual(row.status, 'published');
      assert.strictEqual(row.accounts, 3, 'every account with an email on it, whatever its case');
      assert.strictEqual(row.through_domain, 2, 'the verified ones the domain approved');
    } finally {
      await admin.query('DELETE FROM medguard.pharmacist_domains WHERE domain = $1', [counted]);
    }
  });
});

describe('pharmacist applications', () => {
  test('A PERSONAL EMAIL PLUS AN APPROVED LICENCE GRANTS THE TIER', async (t) => {
    // The case the domain allowlist cannot serve, and the reason approval exists:
    // most community pharmacists have no institutional address. gmail.com is not and
    // must never be allowlisted, so this account can only become a pharmacist by a
    // human approving the PRC licence behind it.
    if (!guard(t)) return;
    const uid = `${ITEST_PREFIX}licensed`;
    const email = `${uid}@gmail.com`;

    const first = await getOrProvisionUser(db, { uid, email, emailVerified: true, signInProvider: 'password' });
    assert.strictEqual(first.role, 'patient', 'a personal address starts as a patient');

    const status = await applyForPharmacist(db, first.user_id, {
      fullName: 'A Pharmacist', licenceNo: '0012345',
    });
    assert.strictEqual(status, 'pending');

    // Applying must NOT grant anything on its own.
    const stillPatient = await getOrProvisionUser(db, { uid, email, emailVerified: true, signInProvider: 'password' });
    assert.strictEqual(stillPatient.role, 'patient', 'applying is not approving');

    // What db/approve-pharmacist.js does.
    await admin.query(
      "UPDATE medguard.pharmacists SET status = 'approved' WHERE user_id = $1", [first.user_id]
    );
    const promoted = await getOrProvisionUser(db, { uid, email, emailVerified: true, signInProvider: 'password' });
    assert.strictEqual(promoted.role, 'pharmacist');
  });

  test('A GOOGLE ACCOUNT CANNOT HOLD THE TIER, EVEN ONCE APPROVED', async (t) => {
    // Product rule, not a security one: approving a PRC licence is what establishes
    // who someone is. Google sign-in is the general-public route, so the tier is
    // withheld however the account was approved.
    if (!guard(t)) return;
    const uid = `${ITEST_PREFIX}google`;
    const email = `${uid}@gmail.com`;
    const user = await getOrProvisionUser(db, {
      uid, email, emailVerified: true, signInProvider: 'password',
    });
    await applyForPharmacist(db, user.user_id, { fullName: 'G P', licenceNo: '9' });
    await decide(db, { userId: user.user_id, decision: 'approve', adminUid: 'itest-admin' });

    const viaPassword = await getOrProvisionUser(db, {
      uid, email, emailVerified: true, signInProvider: 'password',
    });
    assert.strictEqual(viaPassword.role, 'pharmacist');

    const viaGoogle = await getOrProvisionUser(db, {
      uid, email, emailVerified: true, signInProvider: 'google.com',
    });
    assert.strictEqual(viaGoogle.role, 'patient', 'same approved account, wrong provider');
  });

  test('an absent provider grants nothing — fail closed', async (t) => {
    if (!guard(t)) return;
    const uid = `${ITEST_PREFIX}noprovider`;
    await admin.query(
      `INSERT INTO medguard.pharmacist_domains (domain, status) VALUES ($1, 'published')
       ON CONFLICT (domain) DO UPDATE SET status = 'published'`, [ITEST_DOMAIN]
    );
    const user = await getOrProvisionUser(db, {
      uid, email: `someone@${ITEST_DOMAIN}`, emailVerified: true,
    });
    assert.strictEqual(user.role, 'patient');
  });

  test('an approved account is not demoted by re-applying', async (t) => {
    if (!guard(t)) return;
    const uid = `${ITEST_PREFIX}reapply`;
    const user = await getOrProvisionUser(db, { uid, email: `${uid}@gmail.com`, emailVerified: true, signInProvider: 'password' });
    await applyForPharmacist(db, user.user_id, { fullName: 'X', licenceNo: '1' });
    await decide(db, { userId: user.user_id, decision: 'approve', adminUid: 'itest-admin' });

    const status = await applyForPharmacist(db, user.user_id, { fullName: 'Y', licenceNo: '2' });
    assert.strictEqual(status, 'approved');
    const app = await getPharmacistApplication(db, user.user_id);
    assert.strictEqual(app.status, 'approved');
    assert.strictEqual(app.full_name, 'X', 'an approved record is left alone entirely');
  });

  test('an approved licence survives losing the allowlisted domain', async (t) => {
    // Approval is a decision about a named licence. An email change, or a domain
    // being removed from the allowlist, must not quietly revoke it.
    if (!guard(t)) return;
    const uid = `${ITEST_PREFIX}survives`;
    const user = await getOrProvisionUser(db, { uid, email: `${uid}@gmail.com`, emailVerified: true, signInProvider: 'password' });
    await applyForPharmacist(db, user.user_id, { fullName: 'Z', licenceNo: '3' });
    await decide(db, { userId: user.user_id, decision: 'approve', adminUid: 'itest-admin' });

    // Unverified email, no domain anywhere: still a pharmacist.
    const after = await getOrProvisionUser(db, { uid, email: `${uid}@gmail.com`, emailVerified: false, signInProvider: 'password' });
    assert.strictEqual(after.role, 'pharmacist');
  });

  test('never applied means no application, not a pending one', async (t) => {
    if (!guard(t)) return;
    const uid = `${ITEST_PREFIX}noapply`;
    const user = await getOrProvisionUser(db, { uid, email: `${uid}@gmail.com`, emailVerified: true, signInProvider: 'password' });
    assert.strictEqual(await getPharmacistApplication(db, user.user_id), null);
  });
});

describe('the medicine shelf', () => {
  async function freshPatient(uid) {
    const user = await getOrProvisionUser(db, { uid, email: `${uid}@gmail.com`, emailVerified: true, signInProvider: 'password' });
    return { user, patientId: await getPatientId(db, user.user_id) };
  }

  test('a brand name resolves to the canonical drug', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}shelf1`);
    const { added, unresolved } = await addMedication(db, patientId, { drug: 'Warfarin' });
    assert.strictEqual(unresolved, null);
    assert.strictEqual(added.drug_name, 'Warfarin');
    const meds = await listMedications(db, patientId);
    assert.strictEqual(meds.length, 1);
  });

  test('the shelf keeps the name a medicine was picked by', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}label1`);
    const { added } = await addMedication(db, patientId, { drug: 'Acetaminophen', label: 'Paracetamol' });
    assert.strictEqual(added.drug_name, 'Acetaminophen');
    const [med] = await listMedications(db, patientId);
    assert.strictEqual(med.label, 'Paracetamol');
  });

  test('A LABEL IS STORED ONLY IF IT NAMES THE SAME MEDICINE — NEVER FREE TEXT', async (t) => {
    // The shelf holds references to the reference data, never text a user typed: the
    // privacy page says so. A label passes only if it resolves to the very drug being
    // added, so a note, or another medicine's real name, is refused and nothing is stored.
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}label2`);
    const note = await addMedication(db, patientId, { drug: 'Warfarin', label: 'my blood thinner' });
    assert.strictEqual(note.added, null);
    assert.strictEqual(note.badLabel, 'my blood thinner');
    const other = await addMedication(db, patientId, { drug: 'Warfarin', label: 'Paracetamol' });
    assert.strictEqual(other.added, null);
    assert.deepStrictEqual(await listMedications(db, patientId), []);
  });

  test('adding a medicine again by another of its names renames it', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}label3`);
    await addMedication(db, patientId, { drug: 'Acetaminophen', label: 'Paracetamol' });
    await addMedication(db, patientId, { drug: 'Acetaminophen', label: 'Acetaminophen' });
    const meds = await listMedications(db, patientId);
    assert.strictEqual(meds.length, 1);
    assert.strictEqual(meds[0].label, 'Acetaminophen');
  });

  test('an unknown name is reported, not stored', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}shelf2`);
    const { added, unresolved } = await addMedication(db, patientId, { drug: 'Zzzznotadrug' });
    assert.strictEqual(added, null);
    assert.strictEqual(unresolved, 'Zzzznotadrug');
    assert.deepStrictEqual(await listMedications(db, patientId), []);
  });

  test('adding the same medicine twice leaves one row', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}shelf3`);
    await addMedication(db, patientId, { drug: 'Warfarin' });
    await addMedication(db, patientId, { drug: 'Warfarin' });
    assert.strictEqual((await listMedications(db, patientId)).length, 1);
  });

  test('removing reports whether anything was removed', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}shelf4`);
    const { added } = await addMedication(db, patientId, { drug: 'Warfarin' });
    assert.strictEqual(await removeMedication(db, patientId, { drugId: added.drug_id }), true);
    assert.strictEqual(await removeMedication(db, patientId, { drugId: added.drug_id }), false);
  });

  test('the shelf is capped, so the uncapped check path cannot be reached', async (t) => {
    // GET /api/me/medications/check feeds the whole shelf into checkInteractions(),
    // which the pharmacist route caps at 25 for the same reason. Without a ceiling
    // here, a patient account could add hundreds of drugs and then call it.
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}cap`);
    const { rows } = await pool.query(
      'SELECT drug_name FROM medguard.drugs ORDER BY drug_id LIMIT $1', [MAX_SHELF + 3]
    );
    let refusals = 0;
    for (const r of rows) {
      const { limit } = await addMedication(db, patientId, { drug: r.drug_name });
      if (limit) refusals += 1;
    }
    assert.strictEqual((await listMedications(db, patientId)).length, MAX_SHELF);
    assert.strictEqual(refusals, 3, 'the extras are refused, and say why');
  });

  // Products on the shelf (docs/audit/2026-10-21-combination-products-spec.md §6.3).
  // As GET /api/me/medications/check composes it: drugs and combination names by name,
  // products by id.
  const checkShelf = async (patientId) => {
    const meds = await listMedications(db, patientId);
    return checkInteractions(
      db,
      meds.filter((m) => m.kind !== 'product').map((m) => (m.kind === 'combination' ? m.name : m.drug_name)),
      meds.filter((m) => m.kind === 'product').map((m) => m.product_id)
    );
  };

  // Combination names (docs/audit/2026-10-27-combination-names-spec.md §6.1): a third kind of
  // shelf row, by its name, never free text.
  test('the shelf holds a combination name as one row with its ingredients', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}combo-shelf`);
    const { added } = await addMedication(db, patientId, { drug: 'co amoxiclav' });
    assert.deepStrictEqual([added.kind, added.name], ['combination', 'Co-amoxiclav']);
    const meds = await listMedications(db, patientId);
    assert.strictEqual(meds.length, 1);
    assert.deepStrictEqual([meds[0].kind, meds[0].name, meds[0].label], ['combination', 'Co-amoxiclav', 'Co-amoxiclav']);
    assert.deepStrictEqual(meds[0].ingredients, ['Amoxicillin', 'Clavulanic acid']);
    const bad = await addMedication(db, patientId, { drug: 'Co-amoxiclav', label: 'Augmentin' });
    assert.strictEqual(bad.badLabel, 'Augmentin');
    assert.strictEqual((await listMedications(db, patientId)).length, 1);
    assert.strictEqual(await removeMedication(db, patientId, { combinationName: 'CO-AMOXICLAV' }), true);
    assert.strictEqual(await removeMedication(db, patientId, { combinationName: 'Co-amoxiclav' }), false);
  });

  test('a shelf row is exactly one of a drug, a product and a combination name', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}combo-kind`);
    await assert.rejects(
      pool.query(
        `INSERT INTO medguard.patient_medications (patient_id, drug_id, combination_name)
              VALUES ($1, (SELECT drug_id FROM medguard.drugs WHERE drug_name = 'Warfarin'), 'Co-amoxiclav')`,
        [patientId]
      ),
      /patient_medications_one_kind_chk/
    );
  });

  test('a combination name on the shelf with a brand of one of its ingredients is the same ingredient', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}combo-same`);
    await addMedication(db, patientId, { drug: 'Co-amoxiclav' });
    await addMedication(db, patientId, { drug: 'Amoxil' });
    const { sameIngredient, unresolved } = await checkShelf(patientId);
    assert.deepStrictEqual(unresolved, []);
    const amox = sameIngredient.find((s) => s.drug === 'Amoxicillin');
    assert.deepStrictEqual([...amox.entries].sort(), ['Amoxil', 'Co-amoxiclav']);
  });

  test('a combination name that leaves the list stays on the shelf as not in the reference data', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}combo-gone`);
    await addMedication(db, patientId, { drug: 'Co-trimoxazole' });
    await addMedication(db, patientId, { drug: 'Warfarin' });
    const { rows: [kept] } = await admin.query("SELECT * FROM medguard.combination_names WHERE name = 'Co-trimoxazole'");
    await admin.query("DELETE FROM medguard.combination_names WHERE name = 'Co-trimoxazole'");
    try {
      const [gone] = (await listMedications(db, patientId)).filter((m) => m.kind === 'combination');
      assert.deepStrictEqual([gone.name, gone.ingredients], ['Co-trimoxazole', []]);
      const { unresolved, interactions } = await checkShelf(patientId);
      assert.deepStrictEqual(unresolved, ['Co-trimoxazole']);
      assert.deepStrictEqual(interactions, []);
    } finally {
      await admin.query('INSERT INTO medguard.combination_names (name, ingredient_key) VALUES ($1, $2)', [kept.name, kept.ingredient_key]);
    }
  });

  test('two products sharing an ingredient can both be on a shelf, and the check flags it', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}twosources`);
    await addMedication(db, patientId, { drug: 'Tylenol' });
    await addMedication(db, patientId, { drug: 'Excedrin' });
    const meds = await listMedications(db, patientId);
    assert.deepStrictEqual(meds.map((m) => m.kind), ['product', 'product']);
    const { sameIngredient } = await checkShelf(patientId);
    const acetaminophen = sameIngredient.find((s) => s.drug === 'Acetaminophen');
    assert.ok(acetaminophen, JSON.stringify(sameIngredient));
    assert.deepStrictEqual([...acetaminophen.entries].sort(), ['Excedrin', 'Tylenol']);
  });

  test("a product label must be the product's own brand", async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}productlabel`);
    const note = await addMedication(db, patientId, { drug: 'Excedrin', label: 'my headache pills' });
    assert.strictEqual(note.added, null);
    assert.strictEqual(note.badLabel, 'my headache pills');
    assert.deepStrictEqual(await listMedications(db, patientId), []);
    const { added } = await addMedication(db, patientId, { drug: 'Excedrin', label: 'EXCEDRIN' });
    assert.strictEqual(added.brand, 'Excedrin');
    const [med] = await listMedications(db, patientId);
    assert.strictEqual(med.label, 'Excedrin');
  });

  test('a shelf entry survives a re-import of its product', async (t) => {
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}reimport`);
    const client = await admin.connect();
    const sync = async (products) => {
      await client.query('BEGIN');
      const r = await syncProducts(client, { countryCode: 'US', source: 'itest', products });
      await client.query('COMMIT');
      return r;
    };
    try {
      const { rows: [w] } = await client.query("SELECT drug_id FROM medguard.drugs WHERE drug_name = 'Warfarin'");
      const product = { brand: 'Itest Reimport', drugIds: [w.drug_id] };
      await sync([product]);
      const { rows: [p] } = await client.query(
        "SELECT product_id FROM medguard.products WHERE source = 'itest' AND brand = 'Itest Reimport'"
      );
      await addMedication(db, patientId, { productId: p.product_id });
      assert.strictEqual((await sync([product])).unchanged, 1, 'the same product keeps its row');
      assert.strictEqual((await sync([])).keptForShelves, 1, 'a product on a shelf is never removed under it');
      const [med] = await listMedications(db, patientId);
      assert.strictEqual(med.product_id, p.product_id);
    } finally {
      await client.query("DELETE FROM medguard.patient_medications WHERE patient_id = $1", [patientId]);
      await client.query("DELETE FROM medguard.products WHERE source = 'itest'");
      client.release();
    }
  });

  test('a product its source stops listing is retired: kept for its shelf, found by no one else', async (t) => {
    // Security review, 2026-10-22: keeping such a product fully live let any account pin
    // reference data. Adding a product to a shelf must never keep a deregistered brand
    // searchable for everyone else.
    if (!guard(t)) return;
    const { patientId } = await freshPatient(`${ITEST_PREFIX}retired`);
    const other = await freshPatient(`${ITEST_PREFIX}retired2`);
    const client = await admin.connect();
    const sync = async (products) => {
      await client.query('BEGIN');
      const r = await syncProducts(client, { countryCode: 'US', source: 'itest', products });
      await client.query('COMMIT');
      return r;
    };
    try {
      const { rows: [w] } = await client.query("SELECT drug_id FROM medguard.drugs WHERE drug_name = 'Warfarin'");
      const product = { brand: 'Itest Retired', drugIds: [w.drug_id] };
      await sync([product]);
      const { rows: [p] } = await client.query(
        "SELECT product_id FROM medguard.products WHERE source = 'itest' AND brand = 'Itest Retired'"
      );
      await addMedication(db, patientId, { productId: p.product_id });
      await sync([]); // the source no longer lists it

      assert.deepStrictEqual((await resolveEntries(db, { names: ['Itest Retired'] })).entries, []);
      assert.ok(!(await searchDrugs(db, 'Itest Retired', 10)).some((r) => r.kind === 'product'));
      assert.strictEqual(await getPublicProfile(db, { productId: p.product_id }), null, 'its brand page answers 404');
      const late = await addMedication(db, other.patientId, { productId: p.product_id });
      assert.strictEqual(late.added, null, 'a retired product cannot be added to another shelf');

      const [med] = await listMedications(db, patientId);
      assert.strictEqual(med.product_id, p.product_id, 'the shelf that holds it keeps it');
      const { entries } = await checkInteractions(db, [], [p.product_id], { includeRetired: true });
      assert.strictEqual(entries.length, 1, "and the shelf's check still checks it");

      await sync([product]); // listed again
      assert.strictEqual((await resolveEntries(db, { names: ['Itest Retired'] })).entries.length, 1);
    } finally {
      await client.query('DELETE FROM medguard.patient_medications WHERE patient_id = ANY($1)', [[patientId, other.patientId]]);
      await client.query("DELETE FROM medguard.products WHERE source = 'itest'");
      client.release();
    }
  });

  test('deleting the account erases the shelf with it', async (t) => {
    if (!guard(t)) return;
    const { user, patientId } = await freshPatient(`${ITEST_PREFIX}shelf5`);
    await addMedication(db, patientId, { drug: 'Warfarin' });
    assert.strictEqual(await deleteAccount(db, user.user_id), true);
    const { rows } = await pool.query(
      'SELECT count(*)::int n FROM medguard.patient_medications WHERE patient_id = $1', [patientId]
    );
    assert.strictEqual(rows[0].n, 0, 'medications must cascade');
    assert.strictEqual(await getPatientId(db, user.user_id), null);
  });
});

describe('the chat quota', () => {
  const freshUser = async (uid) => getOrProvisionUser(db, {
    uid, email: `${uid}@gmail.com`, emailVerified: true, signInProvider: 'password',
  });

  test('turns are counted up to the limit, then refused', async (t) => {
    if (!guard(t)) return;
    const user = await freshUser(`${ITEST_PREFIX}quota1`);

    for (let i = 1; i <= 3; i += 1) {
      const r = await reserveChatTurn(db, user.user_id, 3);
      assert.strictEqual(r.allowed, true, `turn ${i} should be allowed`);
      assert.strictEqual(r.used, i);
      assert.strictEqual(r.remaining, 3 - i);
    }

    const over = await reserveChatTurn(db, user.user_id, 3);
    assert.strictEqual(over.allowed, false);
    assert.strictEqual(over.remaining, 0);
  });

  // A refusal must not increment. If it did, an account that hit the wall once would
  // stay one turn further over it every time it retried, and lowering the limit could
  // never let anybody back in.
  test('a refused turn is not counted', async (t) => {
    if (!guard(t)) return;
    const user = await freshUser(`${ITEST_PREFIX}quota2`);
    await reserveChatTurn(db, user.user_id, 1);
    await reserveChatTurn(db, user.user_id, 1);
    await reserveChatTurn(db, user.user_id, 1);
    const { rows } = await pool.query(
      `SELECT turns FROM medguard.chat_usage
        WHERE user_id = $1 AND day = (NOW() AT TIME ZONE 'UTC')::date`, [user.user_id]
    );
    assert.strictEqual(rows[0].turns, 1, 'refusals must not push the counter past the limit');
  });

  // Concurrency is the reason the reservation is one statement rather than a SELECT and
  // an UPDATE. Fired together against a limit of 5, exactly 5 may come back allowed.
  test('concurrent turns cannot both pass the last slot', async (t) => {
    if (!guard(t)) return;
    const user = await freshUser(`${ITEST_PREFIX}quota3`);
    const results = await Promise.all(
      Array.from({ length: 12 }, () => reserveChatTurn(db, user.user_id, 5))
    );
    assert.strictEqual(results.filter((r) => r.allowed).length, 5);
  });

  test('the counter holds a count and nothing else', async (t) => {
    if (!guard(t)) return;
    const { rows } = await pool.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'medguard' AND table_name = 'chat_usage'`
    );
    const columns = rows.map((r) => r.column_name).sort();
    assert.deepStrictEqual(columns, ['day', 'turns', 'user_id'],
      'chat_usage must never gain a column that could hold a question or an answer');
  });

  test('usage is erased with the account', async (t) => {
    if (!guard(t)) return;
    const user = await freshUser(`${ITEST_PREFIX}quota4`);
    await reserveChatTurn(db, user.user_id, 5);
    await deleteAccount(db, user.user_id);
    const { rows } = await pool.query(
      'SELECT count(*)::int n FROM medguard.chat_usage WHERE user_id = $1', [user.user_id]
    );
    assert.strictEqual(rows[0].n, 0, 'chat_usage must cascade');
  });
});

describe('least privilege', () => {
  // db/grants.sql. Only meaningful when the API and the operator use different logins;
  // with one login for both there is nothing to separate, so it skips.
  // Owner, 2026-11-06 (docs/audit/2026-11-06-email-domains-spec.md): the API may now write the work-email
  // domains, so the wall moved into the table itself. It still refuses public mail and any malformed
  // name, whatever the API asks.
  test('THE API LOGIN CANNOT WRITE REFERENCE DATA OR LIST A PUBLIC MAIL DOMAIN', async (t) => {
    if (!guard(t)) return;
    if (!separateLogins()) { t.skip('API and admin share a login'); return; }
    for (const sql of [
      'UPDATE medguard.interactions SET severity = severity WHERE false',
      'DELETE FROM medguard.drugs WHERE false',
    ]) {
      await assert.rejects(pool.query(sql), /permission denied/, sql);
    }
    for (const [domain, check] of [['gmail.com', 'public_mail'], ['yahoo.com.ph', 'public_mail'], ['not a domain', 'shape'], ['localhost', 'shape']]) {
      await assert.rejects(
        pool.query('INSERT INTO medguard.pharmacist_domains (domain) VALUES ($1)', [domain]),
        new RegExp(`pharmacist_domains_${check}_chk`), domain,
      );
    }
    const wall = 'itest-wall.example';
    try {
      const { rows } = await pool.query('INSERT INTO medguard.pharmacist_domains (domain) VALUES ($1) RETURNING status', [wall]);
      assert.strictEqual(rows[0].status, 'draft', 'a domain the API adds starts as a draft');
    } finally {
      await admin.query('DELETE FROM medguard.pharmacist_domains WHERE domain = $1', [wall]);
    }
    const { rows } = await pool.query('SELECT rolsuper FROM pg_roles WHERE rolname = current_user');
    assert.strictEqual(rows[0].rolsuper, false, 'the API must not log in as a superuser');
  });

  test('a new domain starts as a draft', async (t) => {
    if (!guard(t)) return;
    const domain = 'itest-draft.example';
    try {
      const { rows } = await admin.query('INSERT INTO medguard.pharmacist_domains (domain) VALUES ($1) RETURNING status', [domain]);
      assert.strictEqual(rows[0].status, 'draft');
    } finally {
      await admin.query('DELETE FROM medguard.pharmacist_domains WHERE domain = $1', [domain]);
    }
  });

  // Builder check, 2026-11-06: with ON CONFLICT DO NOTHING, every db:schema would put a deleted demo
  // domain back, live. It is seeded only where no domain exists at all: a fresh clone.
  test('the seed adds the demo domain only to an empty table, as published', async (t) => {
    if (!guard(t)) return;
    const sql = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
    const seed = sql.slice(sql.indexOf("'medguard.demo'") - 200, sql.indexOf("'medguard.demo'") + 400);
    assert.match(seed, /WHERE NOT EXISTS \(SELECT 1 FROM medguard\.pharmacist_domains\)/);
    const { rows } = await admin.query("SELECT status FROM medguard.pharmacist_domains WHERE domain = 'medguard.demo'");
    assert.strictEqual(rows[0]?.status, 'published');
  });

  test('the API login can read the product tables and write none of them', async (t) => {
    if (!guard(t)) return;
    if (!separateLogins()) { t.skip('API and admin share a login'); return; }
    await pool.query('SELECT 1 FROM medguard.products LIMIT 1');
    await pool.query('SELECT 1 FROM medguard.product_ingredients LIMIT 1');
    for (const sql of [
      "INSERT INTO medguard.products (brand, country_code, source, ingredient_key) VALUES ('x', 'US', 'test', '1')",
      'UPDATE medguard.products SET brand = brand WHERE false',
      'DELETE FROM medguard.product_ingredients WHERE false',
      'DELETE FROM medguard.formulary_combinations WHERE false',
    ]) {
      await assert.rejects(pool.query(sql), /permission denied/, sql);
    }
  });

  test('the API cannot write combination names', async (t) => {
    if (!guard(t)) return;
    if (!separateLogins()) { t.skip('API and admin share a login'); return; }
    await pool.query('SELECT 1 FROM medguard.combination_names LIMIT 1');
    for (const sql of [
      "INSERT INTO medguard.combination_names (name, ingredient_key) VALUES ('Co-test', '1+2')",
      'UPDATE medguard.combination_names SET name = name WHERE false',
      'DELETE FROM medguard.combination_names WHERE false',
    ]) {
      await assert.rejects(pool.query(sql), /permission denied/, sql);
    }
  });

  // Final review, 2026-10-28: combination_names was left out of db/fingerprint.sql, so the local
  // against Cloud SQL comparison would have passed with it empty. Every table the API may only
  // read is rebuilt from committed inputs, and the fingerprint must hash it.
  test('the fingerprint hashes every table the API login may only read', async (t) => {
    if (!guard(t)) return;
    const { rows } = await admin.query(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'medguard' AND c.relkind = 'r'
          AND has_table_privilege('medguard_app', c.oid, 'SELECT')
          AND NOT has_table_privilege('medguard_app', c.oid, 'INSERT')`
    );
    const sql = fs.readFileSync(new URL('../db/fingerprint.sql', import.meta.url), 'utf8');
    // product_ingredients is hashed inside products; pharmacist_domains is the operator's list,
    // not rebuilt from committed inputs.
    const exempt = new Set(['product_ingredients', 'pharmacist_domains']);
    const missing = rows.map((r) => r.relname).filter((name) => !exempt.has(name) && !sql.includes(`'${name}'`));
    assert.deepStrictEqual(missing, [], 'add these tables to db/fingerprint.sql');
  });

  test("product_photos is the administrator's: the API login can write it, and it hangs on no reference row", async (t) => {
    if (!guard(t)) return;
    const ref = `${ITEST_PREFIX}photo`;
    await pool.query(
      `INSERT INTO medguard.product_photos (ref, object_path, credit, uploaded_by) VALUES ($1, 'p/a.jpg', 'Photo: MedGuard', 'uid')`, [ref]);
    try {
      const updated = await pool.query(`UPDATE medguard.product_photos SET object_path = 'p/b.jpg' WHERE ref = $1`, [ref]);
      assert.strictEqual(updated.rowCount, 1);
    } finally {
      const deleted = await pool.query('DELETE FROM medguard.product_photos WHERE ref = $1', [ref]);
      assert.strictEqual(deleted.rowCount, 1);
    }
    const { rows } = await pool.query(
      `SELECT constraint_name FROM information_schema.table_constraints
        WHERE table_schema = 'medguard' AND table_name = 'product_photos' AND constraint_type = 'FOREIGN KEY'`
    );
    assert.deepStrictEqual(rows, [], 'product ids differ between local and Cloud SQL, and a rebuild must leave this table alone');
  });

  test('every table has a privilege decision for the API login', async (t) => {
    // A table added to schema.sql but not to grants.sql would only surface as a 500 on
    // the first request that touched it.
    if (!guard(t)) return;
    const { rows } = await pool.query(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'medguard' AND c.relkind = 'r'
          AND NOT has_table_privilege(current_user, c.oid, 'SELECT')`
    );
    assert.deepStrictEqual(rows.map((r) => r.relname), [], 'add these tables to db/grants.sql');
    // The senders' photos (2026-11-14): written by the API login, and its BIGSERIAL needs the
    // sequence too, which no IDENTITY table here does.
    const { rows: [own] } = await pool.query(
      `SELECT bool_and(has_table_privilege(current_user, 'medguard.photo_submissions', p)) AS table_ok,
              has_sequence_privilege(current_user, 'medguard.photo_submissions_submission_id_seq', 'USAGE') AS sequence_ok
         FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p`
    );
    assert.deepStrictEqual(own, { table_ok: true, sequence_ok: true }, 'photo_submissions in db/grants.sql');
  });
});

// Box photos sent by licensed professionals (docs/audit/2026-11-14-photo-contributions-plan.md).
// The account's own rows, so the API login writes them, and they go with the account.
describe('photo submissions', () => {
  const quiet = { warn() {} };
  const stubBucket = () => {
    const ops = [];
    return {
      ops,
      file: (path) => ({
        save: async () => ops.push(['save', path]),
        copy: async (dest) => ops.push(['copy', path, dest]),
        delete: async () => ops.push(['delete', path]),
      }),
    };
  };
  const sender = (name) => getOrProvisionUser(db, {
    uid: `${ITEST_PREFIX}${name}`, email: `${name}@gmail.com`, emailVerified: true, signInProvider: 'password',
  });
  const insert = (userId, ref, status = 'pending') => pool.query(
    `INSERT INTO medguard.photo_submissions (ref, user_id, object_path, status) VALUES ($1, $2, 'photo-submissions/x.jpg', $3)`,
    [ref, userId, status]);

  test('medguard_app can write photo_submissions, through every statement the routes run', async (t) => {
    if (!guard(t)) return;
    // A real box with no photo and none waiting; a registration on two products if the register
    // has one, so the lists are seen to give one row per photo.
    const { rows: [box] } = await pool.query(
      `SELECT r.ref, count(DISTINCT r.product_id)::int AS products FROM medguard.product_registrations r
        WHERE r.kind IN ('fda-ph', 'hsa')
          AND NOT EXISTS (SELECT 1 FROM medguard.product_photos ph WHERE ph.ref = r.ref)
          AND NOT EXISTS (SELECT 1 FROM medguard.photo_submissions s WHERE s.ref = r.ref)
        GROUP BY r.ref ORDER BY count(DISTINCT r.product_id) DESC, r.ref LIMIT 1`);
    const user = await sender('photo-sender');
    const bucket = stubBucket();
    try {
      const first = await submitPhoto(db, bucket, { ref: box.ref, userId: user.user_id, image: Buffer.from('jpeg'), dailyMax: 10, log: quiet });
      assert.strictEqual((await listWaitingSubmissions(db)).filter((r) => r.ref === box.ref).length, 1,
        `one row for ${box.ref}, on ${box.products} products`);
      assert.deepStrictEqual((await listOwnSubmissions(db, user.user_id)).map((r) => [r.ref, r.status]), [[box.ref, 'pending']]);
      assert.deepStrictEqual(await privateObjectsOf(db, user.user_id), [bucket.ops[0][1]]);

      await rejectSubmission(db, bucket, { submissionId: first.submissionId, reason: 'Blurred', adminUid: 'itest-admin', log: quiet });
      const { rows: [rejected] } = await pool.query(
        `SELECT status, object_path, decided_by, decided_at IS NOT NULL AS dated, decision_reason
           FROM medguard.photo_submissions WHERE submission_id = $1`, [first.submissionId]);
      assert.deepStrictEqual(rejected, { status: 'rejected', object_path: null, decided_by: 'itest-admin', dated: true, decision_reason: 'Blurred' });

      const second = await submitPhoto(db, bucket, { ref: box.ref, userId: user.user_id, image: Buffer.from('jpeg'), dailyMax: 10, log: quiet });
      const published = await approveSubmission(db, bucket, { submissionId: second.submissionId, adminUid: 'itest-admin', log: quiet });
      assert.strictEqual(published.credit, 'Photo: MedGuard contributor');
      const { rows: [photo] } = await pool.query('SELECT uploaded_by FROM medguard.product_photos WHERE ref = $1', [box.ref]);
      assert.strictEqual(photo.uploaded_by, 'itest-admin', 'the approving administrator, never the sender');
      assert.deepStrictEqual((await listOwnSubmissions(db, user.user_id)).map((r) => r.status), ['approved', 'rejected']);
      assert.deepStrictEqual(await privateObjectsOf(db, user.user_id), []);

      // The day's allowance counts every row of the last day, whatever became of it.
      await assert.rejects(
        submitPhoto(db, bucket, { ref: box.ref, userId: user.user_id, image: Buffer.from('jpeg'), dailyMax: 2, log: quiet }),
        { statusCode: 409 }, 'the box has a photo now');
      await pool.query('DELETE FROM medguard.product_photos WHERE ref = $1', [box.ref]);
      await assert.rejects(
        submitPhoto(db, bucket, { ref: box.ref, userId: user.user_id, image: Buffer.from('jpeg'), dailyMax: 2, log: quiet }),
        { statusCode: 429 });
    } finally {
      await pool.query('DELETE FROM medguard.product_photos WHERE ref = $1', [box.ref]);
      await pool.query('DELETE FROM medguard.photo_submissions WHERE user_id = $1', [user.user_id]);
    }
  });

  // Security review, 2026-11-14: an application with a licence that a published domain then approved
  // holds a number nobody checked, and before 2026-11-06 such an approval carried no domain mark
  // either. Only the date the administrator's decision stamps is proof, read as the routes read it.
  test('only a licence the administrator decided on can send, as the routes read the application', async (t) => {
    if (!guard(t)) return;
    await admin.query(
      `INSERT INTO medguard.pharmacist_domains (domain, status) VALUES ($1, 'published')
       ON CONFLICT (domain) DO UPDATE SET status = 'published'`, [ITEST_DOMAIN]);
    const onDomain = (name, emailVerified) => ({
      uid: `${ITEST_PREFIX}${name}`, email: `${name}@${ITEST_DOMAIN}`, emailVerified, signInProvider: 'password',
    });
    const markOf = async (userId) => (await pool.query(
      'SELECT via_domain FROM medguard.pharmacists WHERE user_id = $1', [userId])).rows[0].via_domain;

    // A licence typed, then approved by the domain: no decision.
    const typed = await getOrProvisionUser(db, onDomain('photo-domain', false));
    await applyForPharmacist(db, typed.user_id, { fullName: 'Dr Typed', licenceNo: '7770001', profession: 'doctor' });
    assert.strictEqual((await getOrProvisionUser(db, onDomain('photo-domain', true))).role, 'pharmacist');
    const unchecked = await getPharmacistApplication(db, typed.user_id);
    assert.deepStrictEqual([unchecked.status, unchecked.licence_no, unchecked.decided_at], ['approved', '7770001', null]);
    assert.strictEqual(canSendPhotos(unchecked, `photo-domain@${ITEST_DOMAIN}`, []), false);

    // The administrator's approval.
    const checked = await sender('photo-checked');
    await applyForPharmacist(db, checked.user_id, { fullName: 'Dr Checked', licenceNo: '7770002', profession: 'nurse' });
    await decide(db, { userId: checked.user_id, decision: 'approve', adminUid: 'itest-admin' });
    const human = await getPharmacistApplication(db, checked.user_id);
    assert.ok(human.decided_at, 'selected, and stamped by the decision');
    assert.strictEqual(canSendPhotos(human, 'photo-checked@gmail.com', []), true);

    // Approved by the domain, revoked, then approved by the administrator: the mark stays, and so
    // does the decision.
    const back = await getOrProvisionUser(db, onDomain('photo-back', true));
    await decide(db, { userId: back.user_id, decision: 'revoke', adminUid: 'itest-admin' });
    await applyForPharmacist(db, back.user_id, { fullName: 'Dr Back', licenceNo: '7770003', profession: 'pharmacist' });
    await decide(db, { userId: back.user_id, decision: 'approve', adminUid: 'itest-admin' });
    assert.strictEqual(await markOf(back.user_id), ITEST_DOMAIN);
    assert.strictEqual(canSendPhotos(await getPharmacistApplication(db, back.user_id), `photo-back@${ITEST_DOMAIN}`, []), true);
  });

  test('the unique index refuses a second waiting photo for a box', async (t) => {
    if (!guard(t)) return;
    const user = await sender('photo-twice');
    const ref = `${ITEST_PREFIX}box`;
    try {
      await insert(user.user_id, ref, 'rejected');
      await insert(user.user_id, ref);
      await assert.rejects(insert(user.user_id, ref), /photo_submissions_one_waiting/);
    } finally {
      await pool.query('DELETE FROM medguard.photo_submissions WHERE user_id = $1', [user.user_id]);
    }
  });

  // Owner, 2026-11-14: a sender takes back a waiting photo, and ending a professional's access
  // rejects theirs. The SQL is the point: the lock names the owner, and the row goes outright.
  test('a sender withdraws a waiting photo, and ended access rejects the rest', async (t) => {
    if (!guard(t)) return;
    const user = await sender('photo-withdraw');
    const other = await sender('photo-withdraw-other');
    const bucket = stubBucket();
    const box = (name) => `${ITEST_PREFIX}${name}`;
    const rowOf = async (ref) => (await pool.query(
      'SELECT submission_id, status, object_path, decided_by, decision_reason FROM medguard.photo_submissions WHERE ref = $1', [ref])).rows[0];
    const idOf = async (ref) => Number((await rowOf(ref)).submission_id);
    try {
      await insert(user.user_id, box('w-mine'));
      await insert(other.user_id, box('w-theirs'));
      await insert(user.user_id, box('w-reviewed'), 'rejected');

      // Someone else's photo is a 404, whatever its state, and is left as it was.
      await assert.rejects(
        withdrawSubmission(db, bucket, { submissionId: await idOf(box('w-theirs')), userId: user.user_id, log: quiet }),
        { statusCode: 404, message: 'Photo not found' });
      assert.strictEqual((await rowOf(box('w-theirs'))).status, 'pending');
      // A reviewed one is a 409 and stays.
      await assert.rejects(
        withdrawSubmission(db, bucket, { submissionId: await idOf(box('w-reviewed')), userId: user.user_id, log: quiet }),
        { statusCode: 409 });
      assert.ok(await rowOf(box('w-reviewed')));
      assert.deepStrictEqual(bucket.ops, [], 'nothing was deleted from storage');

      // Their own waiting one goes, object and row, and the box can be sent again.
      await withdrawSubmission(db, bucket, { submissionId: await idOf(box('w-mine')), userId: user.user_id, log: quiet });
      assert.deepStrictEqual(bucket.ops, [['delete', 'photo-submissions/x.jpg']]);
      assert.strictEqual(await rowOf(box('w-mine')), undefined);
      assert.deepStrictEqual((await listOwnSubmissions(db, user.user_id)).map((r) => r.ref), [box('w-reviewed')]);
      assert.strictEqual((await listWaitingSubmissions(db)).some((r) => r.ref === box('w-mine')), false);
      await insert(user.user_id, box('w-mine'));

      // Access ends: the sender's two waiting photos are rejected, another sender's and the
      // sender's own reviewed one are not.
      await insert(user.user_id, box('w-second'));
      assert.strictEqual(await rejectWaitingOf(db, bucket, { userId: user.user_id, adminUid: 'itest-admin', log: quiet }), 2);
      for (const name of ['w-mine', 'w-second']) {
        const { submission_id: _id, ...row } = await rowOf(box(name));
        assert.deepStrictEqual(row, {
          status: 'rejected', object_path: null, decided_by: 'itest-admin', decision_reason: ACCESS_ENDED_REASON,
        }, name);
      }
      assert.strictEqual((await rowOf(box('w-theirs'))).status, 'pending');
      assert.strictEqual((await rowOf(box('w-reviewed'))).decision_reason, null, 'a reviewed row is not touched');
      assert.strictEqual(await rejectWaitingOf(db, bucket, { userId: user.user_id, adminUid: 'itest-admin', log: quiet }), 0);
    } finally {
      await pool.query('DELETE FROM medguard.photo_submissions WHERE user_id = ANY($1)', [[user.user_id, other.user_id]]);
    }
  });

  test('deleting the account removes its rows', async (t) => {
    if (!guard(t)) return;
    const user = await sender('photo-gone');
    await insert(user.user_id, `${ITEST_PREFIX}gone-box`);
    await deleteAccount(db, user.user_id);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM medguard.photo_submissions WHERE user_id = $1', [user.user_id]);
    assert.strictEqual(rows[0].n, 0);
  });
});

// Professional access (docs/audit/2026-10-27-professional-access-spec.md): doctors, nurses and
// pharmacists apply with their profession, and the owner's decision outranks a domain.
describe('applications and decisions', () => {
  const onDomain = (name) => ({
    uid: `${ITEST_PREFIX}${name}`, email: `${name}@${ITEST_DOMAIN}`, emailVerified: true, signInProvider: 'password',
  });
  const allowDomain = () => admin.query(
    `INSERT INTO medguard.pharmacist_domains (domain, status) VALUES ($1, 'published') ON CONFLICT (domain) DO UPDATE SET status = 'published'`, [ITEST_DOMAIN]);

  test('A REVOKED PROFESSIONAL STAYS OUT, EVEN ON AN ALLOWLISTED DOMAIN', async (t) => {
    if (!guard(t)) return;
    await allowDomain();
    const first = await getOrProvisionUser(db, onDomain('revoked'));
    assert.strictEqual(first.role, 'pharmacist');
    await pool.query(
      `UPDATE medguard.pharmacists SET status = 'rejected', decided_at = NOW() WHERE user_id = $1`, [first.user_id]);
    for (let i = 0; i < 2; i++) {
      assert.strictEqual((await getOrProvisionUser(db, onDomain('revoked'))).role, 'patient');
    }
    const { rows: [row] } = await pool.query('SELECT status FROM medguard.pharmacists WHERE user_id = $1', [first.user_id]);
    assert.strictEqual(row.status, 'rejected');
  });

  // Security review, 2026-10-27: re-applying cleared the decision, so the domain re-approved a
  // revoked person on their next visit. A decided row stays decided until the administrator acts.
  test('A REVOKED PROFESSIONAL WHO APPLIES AGAIN IS NOT RE-APPROVED BY THE DOMAIN', async (t) => {
    if (!guard(t)) return;
    await allowDomain();
    const first = await getOrProvisionUser(db, onDomain('reapplied'));
    assert.strictEqual(first.role, 'pharmacist');
    await pool.query(
      `UPDATE medguard.pharmacists SET status = 'rejected', decided_at = NOW(), decided_by = 'admin-uid',
              decision_reason = 'Revoked' WHERE user_id = $1`, [first.user_id]);
    assert.strictEqual(
      await applyForPharmacist(db, first.user_id, { fullName: 'Re Applied', licenceNo: '5550001', profession: 'nurse' }),
      'pending');
    for (let i = 0; i < 2; i++) {
      assert.strictEqual((await getOrProvisionUser(db, onDomain('reapplied'))).role, 'patient');
    }
    const { rows: [row] } = await pool.query(
      'SELECT status, decided_at IS NOT NULL AS decided FROM medguard.pharmacists WHERE user_id = $1', [first.user_id]);
    assert.deepStrictEqual([row.status, row.decided], ['pending', true]);
  });

  // Security review, 2026-10-27: deleting the account erased the decision, so signing up again with
  // the same work email was approved by the domain. A decision's block on domain approval is kept
  // apart from the account, as a fingerprint of the email, and survives its deletion.
  test('A REVOKED PROFESSIONAL WHO DELETES THE ACCOUNT AND SIGNS UP AGAIN STAYS OUT', async (t) => {
    if (!guard(t)) return;
    await allowDomain();
    const first = await getOrProvisionUser(db, onDomain('returning'));
    assert.strictEqual(first.role, 'pharmacist');
    await blockDomainApproval(db, `returning@${ITEST_DOMAIN}`, 'admin-uid');
    await deleteAccount(db, first.user_id);
    const again = await getOrProvisionUser(db, { ...onDomain('returning'), uid: `${ITEST_PREFIX}returning-2` });
    assert.strictEqual(again.role, 'patient');
    await unblockDomainApproval(db, `RETURNING@${ITEST_DOMAIN}`);
    assert.strictEqual((await getOrProvisionUser(db, { ...onDomain('returning'), uid: `${ITEST_PREFIX}returning-2` })).role, 'pharmacist');
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM medguard.domain_blocks WHERE email_sha256 LIKE '%@%'");
    assert.strictEqual(rows[0].n, 0, 'the block holds a fingerprint, never the address');
  });

  // Security review, 2026-10-27: a block on name@domain did not cover name+anything@domain, the same
  // mailbox to most mail systems, which the domain would still approve. The fingerprint drops a
  // +tag. A different mailbox on the domain is one the institution issued, which is what the
  // allowlist trusts.
  test('A BLOCK COVERS THE SAME MAILBOX WRITTEN WITH A +TAG', async (t) => {
    if (!guard(t)) return;
    await allowDomain();
    await blockDomainApproval(db, `tagged@${ITEST_DOMAIN}`, 'admin-uid');
    const tagged = await getOrProvisionUser(db, { ...onDomain('tagged'), email: `Tagged+again@${ITEST_DOMAIN}` });
    assert.strictEqual(tagged.role, 'patient');
    const other = await getOrProvisionUser(db, onDomain('untagged-colleague'));
    assert.strictEqual(other.role, 'pharmacist');
  });

  test('an undecided applicant on an allowlisted domain is still approved by it', async (t) => {
    if (!guard(t)) return;
    await allowDomain();
    const asPatient = await getOrProvisionUser(db, {
      uid: `${ITEST_PREFIX}undecided`, email: 'undecided@gmail.com', emailVerified: true, signInProvider: 'password',
    });
    await applyForPharmacist(db, asPatient.user_id, { fullName: 'Una Decided', licenceNo: '1234567', profession: 'nurse' });
    const onIt = await getOrProvisionUser(db, onDomain('undecided'));
    assert.strictEqual(onIt.role, 'pharmacist');
  });

  // Audit, 2026-11-24: the domain's name replaced the workplace the applicant typed.
  test('a domain approval keeps the workplace the applicant typed', async (t) => {
    if (!guard(t)) return;
    await allowDomain();
    const asPatient = await getOrProvisionUser(db, {
      uid: `${ITEST_PREFIX}typed-work`, email: 'typed-work@gmail.com', emailVerified: true, signInProvider: 'password',
    });
    await applyForPharmacist(db, asPatient.user_id, {
      fullName: 'Tia Typed', licenceNo: '7654321', institution: "St Luke's, Taguig", profession: 'nurse',
    });
    await getOrProvisionUser(db, onDomain('typed-work'));
    const { rows: [row] } = await db.query('SELECT institution, status FROM medguard.pharmacists WHERE user_id = $1', [asPatient.user_id]);
    assert.deepStrictEqual([row.status, row.institution], ['approved', "St Luke's, Taguig"]);
  });

  test('an application records its profession, and a rejected applicant may apply again', async (t) => {
    if (!guard(t)) return;
    const user = await getOrProvisionUser(db, {
      uid: `${ITEST_PREFIX}apply-again`, email: 'apply-again@gmail.com', emailVerified: true, signInProvider: 'password',
    });
    assert.strictEqual(
      await applyForPharmacist(db, user.user_id, { fullName: 'Dr Re Apply', licenceNo: '0011223', profession: 'doctor' }),
      'pending');
    let app = await getPharmacistApplication(db, user.user_id);
    assert.strictEqual(app.profession, 'doctor');
    assert.strictEqual(app.decision_reason, null);
    await pool.query(
      `UPDATE medguard.pharmacists SET status = 'rejected', decision_reason = 'Licence number not on the PRC register',
              decided_at = NOW(), decided_by = 'admin-uid' WHERE user_id = $1`, [user.user_id]);
    app = await getPharmacistApplication(db, user.user_id);
    assert.strictEqual(app.status, 'rejected');
    assert.strictEqual(app.decision_reason, 'Licence number not on the PRC register');
    assert.strictEqual(
      await applyForPharmacist(db, user.user_id, { fullName: 'Dr Re Apply', licenceNo: '0011224', profession: 'doctor' }),
      'pending');
    app = await getPharmacistApplication(db, user.user_id);
    // Final review, 2026-10-27: re-applying keeps the earlier reason, so the administrator sees why
    // they said no before; the applicant is not shown it while pending (/api/auth/me).
    assert.deepStrictEqual([app.status, app.decision_reason, app.licence_no], ['pending', 'Licence number not on the PRC register', '0011224']);
  });

  test('a profession outside the three is refused by the database', async (t) => {
    if (!guard(t)) return;
    const user = await getOrProvisionUser(db, {
      uid: `${ITEST_PREFIX}dentist`, email: 'dentist@gmail.com', emailVerified: true, signInProvider: 'password',
    });
    await assert.rejects(
      () => applyForPharmacist(db, user.user_id, { fullName: 'D Entist', licenceNo: '7654321', profession: 'dentist' }),
      /pharmacists_profession_chk/);
  });
});

// The administrator's decisions (professional-access spec §6): approve, reject with a reason the
// applicant sees, revoke; each records who decided and when, and takes effect on the next request.
describe('the administrator', () => {
  const ADMIN = 'admin-uid-itest';
  const applicant = async (name, profession = 'doctor') => {
    const user = await getOrProvisionUser(db, {
      uid: `${ITEST_PREFIX}${name}`, email: `${name}@gmail.com`, emailVerified: true, signInProvider: 'password',
    });
    await applyForPharmacist(db, user.user_id, { fullName: `Dr ${name}`, licenceNo: '1112223', profession });
    return user;
  };
  const roleOf = async (name) => (await getOrProvisionUser(db, {
    uid: `${ITEST_PREFIX}${name}`, email: `${name}@gmail.com`, emailVerified: true, signInProvider: 'password',
  })).role;

  test('approving an applicant makes them a professional on their next request', async (t) => {
    if (!guard(t)) return;
    const user = await applicant('adm-approve');
    const row = await decide(db, { userId: user.user_id, decision: 'approve', reason: null, adminUid: ADMIN });
    assert.deepStrictEqual([row.status, row.decided_by, row.profession], ['approved', ADMIN, 'doctor']);
    assert.ok(row.decided_at);
    assert.strictEqual(await roleOf('adm-approve'), 'pharmacist');
  });

  // Audit, 2026-11-24: a decision lands only on the application the page showed.
  test('a decision on an application re-sent with another licence is refused, and nothing changes', async (t) => {
    if (!guard(t)) return;
    const user = await applicant('adm-changed');
    await applyForPharmacist(db, user.user_id, { fullName: 'Dr adm-changed', licenceNo: '9998887', profession: 'doctor' });
    await assert.rejects(
      () => decide(db, { userId: user.user_id, decision: 'approve', adminUid: ADMIN, seen: { status: 'pending', licenceNo: '1112223', fullName: 'Dr adm-changed', profession: 'doctor' } }),
      (err) => err.statusCode === 409,
    );
    assert.strictEqual(await roleOf('adm-changed'), 'patient');
    // The register is checked by name and licence together: another name on the same licence is a change too.
    await assert.rejects(
      () => decide(db, { userId: user.user_id, decision: 'approve', adminUid: ADMIN, seen: { status: 'pending', licenceNo: '9998887', fullName: 'Dr Someone Else', profession: 'doctor' } }),
      (err) => err.statusCode === 409,
    );
    const row = await decide(db, { userId: user.user_id, decision: 'approve', adminUid: ADMIN, seen: { status: 'pending', licenceNo: '9998887', fullName: 'Dr adm-changed', profession: 'doctor' } });
    assert.strictEqual(row.status, 'approved');
    assert.strictEqual(await decide(db, { userId: 999999999, decision: 'approve', adminUid: ADMIN, seen: { status: 'pending', licenceNo: null, fullName: null, profession: null } }), null);
  });

  test('a rejection keeps the applicant a patient, and they are told why', async (t) => {
    if (!guard(t)) return;
    const user = await applicant('adm-reject', 'nurse');
    await decide(db, { userId: user.user_id, decision: 'reject', reason: 'Licence number not on the PRC register', adminUid: ADMIN });
    assert.strictEqual(await roleOf('adm-reject'), 'patient');
    const app = await getPharmacistApplication(db, user.user_id);
    assert.deepStrictEqual([app.status, app.decision_reason], ['rejected', 'Licence number not on the PRC register']);
  });

  test('approve then revoke leaves the later decision, its time and its decider', async (t) => {
    if (!guard(t)) return;
    const user = await applicant('adm-revoke');
    const approved = await decide(db, { userId: user.user_id, decision: 'approve', reason: null, adminUid: ADMIN });
    const revoked = await decide(db, { userId: user.user_id, decision: 'revoke', reason: 'Licence lapsed', adminUid: 'admin-2' });
    assert.deepStrictEqual([revoked.status, revoked.decided_by, revoked.decision_reason], ['rejected', 'admin-2', 'Licence lapsed']);
    assert.ok(new Date(revoked.decided_at) >= new Date(approved.decided_at));
    assert.strictEqual(await roleOf('adm-revoke'), 'patient');
  });

  test('a decision on an account deleted meanwhile changes nothing', async (t) => {
    if (!guard(t)) return;
    const user = await applicant('adm-gone');
    await deleteAccount(db, user.user_id);
    assert.strictEqual(await decide(db, { userId: user.user_id, decision: 'approve', reason: null, adminUid: ADMIN }), null);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM medguard.pharmacists WHERE user_id = $1', [user.user_id]);
    assert.strictEqual(rows[0].n, 0);
  });

  test('a revoke blocks the domain even after the account is deleted, and an approval lifts it', async (t) => {
    if (!guard(t)) return;
    await admin.query(`INSERT INTO medguard.pharmacist_domains (domain, status) VALUES ($1, 'published') ON CONFLICT (domain) DO UPDATE SET status = 'published'`, [ITEST_DOMAIN]);
    const claims = { uid: `${ITEST_PREFIX}adm-domain`, email: `adm-domain@${ITEST_DOMAIN}`, emailVerified: true, signInProvider: 'password' };
    const first = await getOrProvisionUser(db, claims);
    assert.strictEqual(first.role, 'pharmacist');
    await decide(db, { userId: first.user_id, decision: 'revoke', reason: null, adminUid: ADMIN });
    await deleteAccount(db, first.user_id);
    const again = await getOrProvisionUser(db, { ...claims, uid: `${ITEST_PREFIX}adm-domain-2` });
    assert.strictEqual(again.role, 'patient');
    await applyForPharmacist(db, again.user_id, { fullName: 'Dr Back', licenceNo: '9990001', profession: 'doctor' });
    await decide(db, { userId: again.user_id, decision: 'approve', reason: null, adminUid: ADMIN });
    assert.strictEqual((await getOrProvisionUser(db, { ...claims, uid: `${ITEST_PREFIX}adm-domain-2` })).role, 'pharmacist');
  });

  test('the lists and the count agree, and the domains are listed', async (t) => {
    if (!guard(t)) return;
    await applicant('adm-list');
    const { pending, approved, rejected, counts } = await listApplications(db);
    assert.strictEqual(counts.pending, pending.length);
    assert.ok(pending.some((r) => r.email === 'adm-list@gmail.com' && r.profession === 'doctor' && r.licence_no === '1112223'));
    assert.ok(Array.isArray(approved) && Array.isArray(rejected));
    assert.ok(pending.every((r, i) => i === 0 || new Date(pending[i - 1].created_at) <= new Date(r.created_at)));
    assert.ok((await listDomains(db)).every((d) => typeof d.domain === 'string'));
  });

  test('the fallback script revokes to rejected, as the page does', async (t) => {
    if (!guard(t)) return;
    const user = await applicant('adm-script');
    await decide(db, { userId: user.user_id, decision: 'approve', reason: null, adminUid: ADMIN });
    const run = spawnSync(process.execPath, ['db/approve-pharmacist.js', 'adm-script@gmail.com', '--revoke'], { encoding: 'utf8' });
    assert.strictEqual(run.status, 0, run.stderr);
    const app = await getPharmacistApplication(db, user.user_id);
    assert.strictEqual(app.status, 'rejected');
    assert.strictEqual(await roleOf('adm-script'), 'patient');
  });
});

// Final review, 2026-10-28: a combination name hides any brand spelt like it, and a drug name or
// alias spelt like it hides the combination. Either would change what the name means without a
// word: a brand "Co-Trimoxazole" of another ingredient set, or an alias that drops trimethoprim.
// So nothing may share a combination name's spelling (spaces and hyphens aside) unless it means
// the same ingredients.
const SQUEEZE = (col) => `regexp_replace(lower(${col}), '[[:space:]–—-]', '', 'g')`;
const COLLISIONS = `
  WITH c AS (SELECT name, ingredient_key, ${SQUEEZE('name')} AS sq FROM medguard.combination_names)
  SELECT c.name, 'brand ' || p.brand AS what
    FROM c JOIN medguard.products p
      ON ${SQUEEZE('p.brand')} = c.sq AND p.retired_at IS NULL AND p.ingredient_key <> c.ingredient_key
  UNION ALL
  SELECT c.name, 'drug ' || d.drug_name
    FROM c JOIN medguard.drugs d
      ON ${SQUEEZE('d.drug_name')} = c.sq OR ${SQUEEZE('d.generic_name')} = c.sq
      OR EXISTS (SELECT 1 FROM unnest(d.alt_names) a WHERE ${SQUEEZE('a')} = c.sq)
   ORDER BY 1, 2`;

describe('combination names', () => {
  test('NO BRAND, DRUG NAME OR ALIAS IS SPELT LIKE A COMBINATION NAME AND MEANS SOMETHING ELSE', async (t) => {
    if (!guard(t)) return;
    assert.deepStrictEqual((await admin.query(COLLISIONS)).rows, []);
    // The check catches one: an alias that would make Co-trimoxazole sulfamethoxazole alone.
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "UPDATE medguard.drugs SET alt_names = array_append(alt_names, 'Co-trimoxazole') WHERE drug_name = 'Sulfamethoxazole'");
      assert.deepStrictEqual((await client.query(COLLISIONS)).rows, [{ name: 'Co-trimoxazole', what: 'drug Sulfamethoxazole' }]);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});

// Spec §3: the names left out are reported with the reason, not only kept in a file comment.
test('seeding reports each combination name it leaves out, with the reason, and seeds the eleven', async (t) => {
  if (!guard(t)) return;
  const run = spawnSync(process.execPath, ['db/seed-aliases.js'], { encoding: 'utf8' });
  assert.strictEqual(run.status, 0, run.stderr);
  for (const line of [
    'Co-beneldopa: no benserazide in DDInter',
    'Co-fluampicil: no flucloxacillin in DDInter',
    'Co-magaldrox: no aluminium hydroxide in DDInter',
    'Co-phenotrope: atropine is two DDInter drugs, and a combination name is never a guess',
  ]) assert.ok(run.stdout.includes(line), `${line}\n---\n${run.stdout}`);
  assert.match(run.stdout, /Combination names seeded: 11\./);
  const { rows } = await admin.query('SELECT count(*)::int AS n FROM medguard.combination_names');
  assert.strictEqual(rows[0].n, 11);
});

// Final review of professional access, 2026-10-27: a second block (approve, revoke, approve,
// revoke) kept the first decider and date, so the record named the oldest decision.
test('a repeated domain block records the latest decision', async (t) => {
  if (!guard(t)) return;
  const email = `twice-blocked@${ITEST_DOMAIN}`;
  const sha = (await admin.query("SELECT encode(sha256(convert_to($1, 'UTF8')), 'hex') AS h", [email])).rows[0].h;
  try {
    await blockDomainApproval(db, email, 'first-admin');
    await admin.query("UPDATE medguard.domain_blocks SET decided_at = now() - interval '1 day' WHERE email_sha256 = $1", [sha]);
    await blockDomainApproval(db, email, 'second-admin');
    const { rows: [row] } = await admin.query(
      'SELECT decided_by, decided_at > now() - interval \'1 hour\' AS fresh FROM medguard.domain_blocks WHERE email_sha256 = $1', [sha]);
    assert.deepStrictEqual(row, { decided_by: 'second-admin', fresh: true });
  } finally {
    await unblockDomainApproval(db, email);
  }
});
