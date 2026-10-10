#!/usr/bin/env node
// Grant the pharmacist tier to an account, after checking their PRC licence number.
//
// This is the access-control boundary for /check, /ask and the interaction data, and
// it is deliberately a human decision. There is no public API to verify a PRC licence
// — the Commission publishes a web portal, not a service — so the check is: look the
// licence number up on the PRC roster, confirm it belongs to the person who applied,
// then run this.
//
// Nothing in the API can approve an account. POST /api/me/pharmacist-application only
// ever writes a PENDING row, because a route that let applicants set their own status
// would be self-assertion wearing a form.
//
// Usage:
//   node db/approve-pharmacist.js                    # list pending applications
//   node db/approve-pharmacist.js <email>            # approve that account
//   node db/approve-pharmacist.js <email> --revoke   # demote back to pending
//
// Reads DB_* from .env (shell env wins).
import '../src/config/env.js';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';

const { Pool } = pg;
const [email, flag] = process.argv.slice(2);
const revoking = flag === '--revoke';

const pool = new Pool(adminPoolConfig());

async function listPending() {
  const { rows } = await pool.query(
    `SELECT u.email, ph.full_name, ph.licence_no, ph.institution, ph.created_at
       FROM medguard.pharmacists ph
       JOIN medguard.app_users u ON u.user_id = ph.user_id
      WHERE ph.status = 'pending'
      ORDER BY ph.created_at`
  );
  if (!rows.length) {
    console.log('No pending applications.');
    return;
  }
  console.log(`${rows.length} pending application(s):\n`);
  for (const r of rows) {
    console.log(`  ${r.email}`);
    console.log(`    name:     ${r.full_name || '(not given)'}`);
    console.log(`    licence:  ${r.licence_no || '(not given)'}   <- check this on the PRC roster`);
    console.log(`    applied:  ${r.created_at.toISOString().slice(0, 10)}\n`);
  }
  console.log('Approve with:  node db/approve-pharmacist.js <email>');
}

async function setStatus(target, status) {
  const { rows } = await pool.query(
    `UPDATE medguard.pharmacists ph
        SET status = $2
       FROM medguard.app_users u
      WHERE u.user_id = ph.user_id AND lower(u.email) = lower($1)
  RETURNING u.email, ph.full_name, ph.licence_no`,
    [target, status]
  );
  if (!rows.length) {
    // Reported, never silent: a typo in an email would otherwise look like success
    // and leave someone waiting for access that was never granted.
    console.error(`No pharmacist application found for "${target}".`);
    console.error('They must sign in and apply first — this script approves, it does not create.');
    process.exitCode = 1;
    return;
  }
  const r = rows[0];
  console.log(`${status === 'approved' ? 'Approved' : 'Revoked'}: ${r.email} (${r.full_name || 'no name'}, licence ${r.licence_no || 'none'})`);
  console.log('Takes effect on their next request — the role is recomputed per request.');
}

try {
  if (!email) await listPending();
  else await setStatus(email, revoking ? 'pending' : 'approved');
} finally {
  await pool.end();
}
