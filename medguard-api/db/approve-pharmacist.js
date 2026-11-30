#!/usr/bin/env node
// Grants the tier after a person checks the PRC licence on the roster; nothing in the API can
// approve.
// node db/approve-pharmacist.js [<email> [--revoke]]
import '../src/config/env.js';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { decide } from '../src/services/admin.js';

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

// The same decision as the admin page (src/services/admin.js).
async function setStatus(target, decision) {
  const { rows: [found] } = await pool.query(
    `SELECT ph.user_id FROM medguard.pharmacists ph JOIN medguard.app_users u ON u.user_id = ph.user_id
      WHERE lower(u.email) = lower($1)`,
    [target]
  );
  const decided = found ? await decide(pool, { userId: found.user_id, decision, reason: null, adminUid: 'cli' }) : null;
  const rows = decided ? [decided] : [];
  if (!rows.length) {
    // A typo would otherwise look like success.
    console.error(`No pharmacist application found for "${target}".`);
    console.error('They must sign in and apply first — this script approves, it does not create.');
    process.exitCode = 1;
    return;
  }
  const r = rows[0];
  console.log(`${decision === 'approve' ? 'Approved' : 'Revoked'}: ${r.email} (${r.full_name || 'no name'}, licence ${r.licence_no || 'none'})`);
  console.log('Takes effect on their next request — the role is recomputed per request.');
  if (decision === 'revoke') console.log('Photos they sent that are still waiting are not removed by this script: reject them on /admin/photos.');
}

try {
  if (!email) await listPending();
  else await setStatus(email, revoking ? 'revoke' : 'approve');
} finally {
  await pool.end();
}
