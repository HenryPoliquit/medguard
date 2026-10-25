// Layer 3 (services). The only SQL behind the chat quota.
//
// This service stores no question, no answer and no tool call — only how many turns an
// account has spent today. See db/schema.sql for why that restraint is structural rather
// than an omission: a pharmacist's question is about the person at the counter, and
// MedGuard holds nothing about that person, ever.

// Reserve one chat turn for `userId`, atomically.
//
// The whole check is one statement on purpose. A SELECT followed by an UPDATE would let
// two requests arriving together both read `turns = max - 1` and both proceed, which on
// a billed endpoint means the quota is advisory. Here the conflict target matches an
// existing row, the WHERE decides whether the increment happens, and a skipped update
// returns no row — so "over quota" and "was not incremented" are the same fact.
//
// The day is UTC rather than the server's local date so a redeploy into another region
// cannot hand somebody a second allowance, or take one away.
async function reserveChatTurn(pg, userId, max) {
  const { rows } = await pg.query(
    `INSERT INTO medguard.chat_usage (user_id, day, turns)
          VALUES ($1, (NOW() AT TIME ZONE 'UTC')::date, 1)
     ON CONFLICT (user_id, day) DO UPDATE
            SET turns = medguard.chat_usage.turns + 1
          WHERE medguard.chat_usage.turns < $2
      RETURNING turns, day`,
    [userId, max],
  );

  if (!rows.length) return { allowed: false, used: max, remaining: 0, max };
  const used = Number(rows[0].turns);
  return { allowed: true, used, remaining: Math.max(0, max - used), max, day: rows[0].day };
}

// Give back a turn the model refused (Vertex's quota) before any model call answered, so
// nothing was billed. On the day it was reserved, so a refusal straddling midnight UTC
// cannot take from the next day's count. Never below zero.
async function releaseChatTurn(pg, userId, day) {
  await pg.query(
    `UPDATE medguard.chat_usage SET turns = turns - 1
      WHERE user_id = $1 AND day = $2 AND turns > 0`,
    [userId, day],
  );
}

export { reserveChatTurn, releaseChatTurn };
