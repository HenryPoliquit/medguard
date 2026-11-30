// Called behind authenticateAdmin and by db/approve-pharmacist.js, so both decide the same way.
import { blockDomainApproval, unblockDomainApproval } from './users.js';
import { normaliseDomain, domainProblem, DOMAIN_WORDS } from '../config/domains.js';

const ROW = `ph.user_id, u.email, ph.full_name, ph.licence_no, ph.profession, ph.institution, ph.status,
             ph.created_at, ph.decided_by, ph.decided_at, ph.decision_reason`;

export async function listApplications(pg) {
  const { rows } = await pg.query(
    `SELECT ${ROW}
       FROM medguard.pharmacists ph JOIN medguard.app_users u ON u.user_id = ph.user_id
      ORDER BY ph.created_at, ph.user_id`
  );
  const byDecision = (a, b) => new Date(b.decided_at ?? b.created_at) - new Date(a.decided_at ?? a.created_at);
  const pending = rows.filter((r) => r.status === 'pending');
  return {
    pending,
    approved: rows.filter((r) => r.status === 'approved').sort(byDecision),
    rejected: rows.filter((r) => r.status === 'rejected').sort(byDecision),
    counts: { pending: pending.length },
  };
}

export async function countPending(pg) {
  const { rows } = await pg.query(`SELECT count(*)::int AS n FROM medguard.pharmacists WHERE status = 'pending'`);
  return rows[0]?.n ?? 0;
}

const STATUS = { approve: 'approved', reject: 'rejected', revoke: 'rejected' };

// Reject and revoke block domain approval by the email's fingerprint, in the same transaction.
// `seen` is the application as the page showed it; a re-application since then is refused with 409.
export async function decide(pg, { userId, decision, reason = null, adminUid, seen = null }) {
  const status = STATUS[decision];
  if (!status) throw new Error(`Unknown decision: ${decision}`);
  const client = await (pg.pool ?? pg).connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE medguard.pharmacists ph
          SET status = $2, decision_reason = $3, decided_by = $4, decided_at = NOW()
         FROM medguard.app_users u
        WHERE ph.user_id = $1 AND u.user_id = ph.user_id
          AND (NOT $5::boolean OR (ph.status = $6 AND ph.licence_no IS NOT DISTINCT FROM $7
               AND ph.full_name IS NOT DISTINCT FROM $8 AND ph.profession IS NOT DISTINCT FROM $9))
    RETURNING ${ROW}`,
      [userId, status, status === 'approved' ? null : (reason?.trim() || null), adminUid,
        seen != null, seen?.status ?? null, seen?.licenceNo ?? null, seen?.fullName ?? null, seen?.profession ?? null]
    );
    const row = rows[0] ?? null;
    if (!row && seen) {
      const { rows: [still] } = await client.query('SELECT 1 FROM medguard.pharmacists WHERE user_id = $1', [userId]);
      if (still) throw refusal(409, 'This application changed after the page was read. Read it again before deciding.');
    }
    if (row && status === 'approved') await unblockDomainApproval(client, row.email);
    else if (row) await blockDomainApproval(client, row.email, adminUid);
    await client.query('COMMIT');
    return row;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// A draft or unpublished domain grants nothing; only one that is not live can be edited or deleted.
// The table's CHECKs are the wall.

const DOMAIN_COLS = 'domain_id AS id, domain, institution, note, status, changed_by, changed_at, created_at';
const EMAIL_DOMAIN = "lower(regexp_replace(u.email, '^.*@', ''))";
const MARKED = "ph.via_domain = $1 AND ph.status = 'approved' AND ph.decided_at IS NULL";

const refusal = (statusCode, words, field) => Object.assign(new Error(words), {
  statusCode, ...(field ? { fields: { [field]: words } } : {}),
});
const notFound = () => refusal(404, 'Domain not found');

export async function listDomains(pg) {
  const { rows } = await pg.query(
    `SELECT ${DOMAIN_COLS},
            (SELECT count(*)::int FROM medguard.app_users u WHERE ${EMAIL_DOMAIN} = d.domain) AS accounts,
            (SELECT count(*)::int FROM medguard.pharmacists ph
              WHERE ph.via_domain = d.domain AND ph.status = 'approved' AND ph.decided_at IS NULL) AS through_domain
       FROM medguard.pharmacist_domains d
      ORDER BY d.domain`
  );
  return rows;
}

function checkedDomain(raw) {
  const domain = normaliseDomain(raw);
  const problem = domainProblem(domain);
  if (problem) throw refusal(400, DOMAIN_WORDS[problem], 'domain');
  return domain;
}

function databaseRefusal(err) {
  if (err.code === '23505') return refusal(409, DOMAIN_WORDS.duplicate, 'domain');
  if (err.code === '23514' && /public_mail/.test(err.constraint ?? '')) return refusal(400, DOMAIN_WORDS.public, 'domain');
  if (err.code === '23514' && /shape|domain_chk/.test(err.constraint ?? '')) return refusal(400, DOMAIN_WORDS.shape, 'domain');
  return err;
}

const statusOf = async (pg, id) => (await pg.query(
  'SELECT status FROM medguard.pharmacist_domains WHERE domain_id = $1', [id])).rows[0]?.status;

export async function addDomain(pg, { domain, institution = null, note = null }) {
  const name = checkedDomain(domain);
  try {
    const { rows } = await pg.query(
      `INSERT INTO medguard.pharmacist_domains (domain, institution, note, status)
       VALUES ($1, $2, $3, 'draft') RETURNING ${DOMAIN_COLS}`,
      [name, institution || null, note || null]
    );
    return rows[0];
  } catch (err) {
    throw databaseRefusal(err);
  }
}

export async function editDomain(pg, id, { domain, institution = null, note = null }) {
  const name = checkedDomain(domain);
  let rows;
  try {
    ({ rows } = await pg.query(
      `UPDATE medguard.pharmacist_domains SET domain = $2, institution = $3, note = $4
        WHERE domain_id = $1 AND status <> 'published' RETURNING ${DOMAIN_COLS}`,
      [id, name, institution || null, note || null]
    ));
  } catch (err) {
    throw databaseRefusal(err);
  }
  if (rows[0]) return rows[0];
  if (await statusOf(pg, id)) throw refusal(409, 'Unpublish it first.');
  throw notFound();
}

export async function publishDomain(pg, id, adminUid) {
  const { rows } = await pg.query(
    `UPDATE medguard.pharmacist_domains SET status = 'published', changed_by = $2, changed_at = NOW()
      WHERE domain_id = $1 AND status <> 'published' RETURNING ${DOMAIN_COLS}`,
    [id, adminUid]
  );
  if (rows[0]) return rows[0];
  if (await statusOf(pg, id)) throw refusal(409, 'It is already published.');
  throw notFound();
}

// Approvals the domain alone gave are taken back; one with a licence behind it goes back to
// waiting.
export async function unpublishDomain(pg, id, adminUid) {
  const client = await (pg.pool ?? pg).connect();
  try {
    await client.query('BEGIN');
    const { rows: [found] } = await client.query(
      'SELECT domain, status FROM medguard.pharmacist_domains WHERE domain_id = $1 FOR UPDATE', [id]);
    if (!found) throw notFound();
    if (found.status !== 'published') throw refusal(409, 'It is not published.');
    const { rows: [row] } = await client.query(
      `UPDATE medguard.pharmacist_domains SET status = 'unpublished', changed_by = $2, changed_at = NOW()
        WHERE domain_id = $1 RETURNING ${DOMAIN_COLS}`,
      [id, adminUid]
    );
    const waiting = await client.query(
      `UPDATE medguard.pharmacists ph SET status = 'pending', via_domain = NULL
        WHERE ${MARKED} AND ph.licence_no IS NOT NULL`,
      [found.domain]
    );
    const removed = await client.query(
      `DELETE FROM medguard.pharmacists ph WHERE ${MARKED} AND ph.licence_no IS NULL`,
      [found.domain]
    );
    await client.query('COMMIT');
    return { ...row, removed: removed.rowCount, pending: waiting.rowCount };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteDomain(pg, id) {
  const { rows } = await pg.query(
    `DELETE FROM medguard.pharmacist_domains WHERE domain_id = $1 AND status <> 'published' RETURNING domain_id`,
    [id]
  );
  if (rows[0]) return;
  if (await statusOf(pg, id)) throw refusal(409, 'Unpublish it first.');
  throw notFound();
}
