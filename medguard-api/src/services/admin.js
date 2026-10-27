// The site administrator's work (docs/audit/2026-10-27-professional-access-spec.md §6): the
// professional applications, the decisions on them, and the work-email domains, read-only. Called
// only behind authenticateAdmin (src/routes/admin.js) and by db/approve-pharmacist.js, so the page
// and the fallback script decide the same way.
import { blockDomainApproval, unblockDomainApproval } from './users.js';

const ROW = `ph.user_id, u.email, ph.full_name, ph.licence_no, ph.profession, ph.institution, ph.status,
             ph.created_at, ph.decided_by, ph.decided_at, ph.decision_reason`;

// Every application, by status: the waiting ones oldest first (first come, first checked), the
// decided ones newest decision first. Domain-approved rows sit among the approved, with no profession.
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

// One decision. Approve grants the tier and lifts any block on domain approval; reject and revoke
// (a revoke is a rejection of someone approved) keep the account a patient, tell them the reason
// if one is given, and block domain approval by the email's fingerprint, which outlives the
// account. Every decision records who and when. A row that no longer exists answers null.
//
// The decision and its block are one transaction: a revoke never commits without its block
// (security review, 2026-10-27). `pg` is fastify.pg ({ query, pool }) or a node-postgres Pool,
// as the fallback script passes.
export async function decide(pg, { userId, decision, reason = null, adminUid }) {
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
    RETURNING ${ROW}`,
      [userId, status, status === 'approved' ? null : (reason?.trim() || null), adminUid]
    );
    const row = rows[0] ?? null;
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

export async function listDomains(pg) {
  const { rows } = await pg.query(
    'SELECT domain, institution, note, created_at FROM medguard.pharmacist_domains ORDER BY domain'
  );
  return rows;
}
