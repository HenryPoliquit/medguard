import { test } from 'node:test';
import assert from 'node:assert';
import { decide } from '../src/services/admin.js';

// Security review, 2026-10-27: a decision and its domain block were two statements, so a failed
// block left a revoke committed without it. They are one transaction: all or nothing.
function recordingPg({ failOn = null } = {}) {
  const sent = [];
  const client = {
    async query(text) {
      sent.push(text.trim().split(/\s+/).slice(0, 3).join(' '));
      if (failOn && text.includes(failOn)) throw new Error('insert failed');
      if (text.includes('UPDATE medguard.pharmacists')) {
        return { rows: [{ user_id: 5, email: 'a@hospital.ph', status: 'rejected' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release() { sent.push('RELEASE'); },
  };
  return { sent, pg: { query: client.query, pool: { connect: async () => client } } };
}

test('A REVOKE NEVER COMMITS WITHOUT ITS DOMAIN BLOCK', async () => {
  const { sent, pg } = recordingPg({ failOn: 'INSERT INTO medguard.domain_blocks' });
  await assert.rejects(() => decide(pg, { userId: 5, decision: 'revoke', reason: null, adminUid: 'admin' }), /insert failed/);
  assert.ok(sent.includes('BEGIN'), sent.join(' | '));
  assert.ok(sent.includes('ROLLBACK'), sent.join(' | '));
  assert.ok(!sent.includes('COMMIT'), sent.join(' | '));
  assert.ok(sent.includes('RELEASE'));
});

test('a decision and its block commit together', async () => {
  const { sent, pg } = recordingPg();
  const row = await decide(pg, { userId: 5, decision: 'revoke', reason: 'Lapsed', adminUid: 'admin' });
  assert.equal(row.status, 'rejected');
  assert.deepEqual(sent.filter((s) => ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(s)), ['BEGIN', 'COMMIT']);
  assert.ok(sent.some((s) => s.startsWith('INSERT INTO medguard.domain_blocks')));
});
