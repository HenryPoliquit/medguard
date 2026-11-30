// Stores only how many turns an account spent today, never a question or answer.

// One statement, so two requests at once cannot both pass the quota. UTC day, so a region change
// gives no second allowance.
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

// Only before any model call answered, on the day it was reserved; never below zero.
async function releaseChatTurn(pg, userId, day) {
  await pg.query(
    `UPDATE medguard.chat_usage SET turns = turns - 1
      WHERE user_id = $1 AND day = $2 AND turns > 0`,
    [userId, day],
  );
}

export { reserveChatTurn, releaseChatTurn };
