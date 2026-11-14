// Box photos sent by professionals with a checked PRC licence, and the administrator's review of
// them (docs/audit/2026-11-14-photo-contributions-plan.md). A sent photo waits at a private path of
// the photo bucket, photo-submissions/, which the bucket's rules never serve; only the API reads or
// writes it. Approving copies it to the public path and publishes it through publishObject under the
// administrator's name; rejecting deletes it at once, because a dispensed box can show a patient's
// label. The rows are account data (medguard.photo_submissions) and go with the account.
import { randomUUID } from 'node:crypto';
import { CACHE_CONTROL, publishObject, deleteQuietly } from './photos.js';

// What a published contribution says: never the sender's name.
const CREDIT = 'Photo: MedGuard contributor';

const refusal = (statusCode, words) => Object.assign(new Error(words), { statusCode });

// An application approved by a decision the administrator recorded, with a licence number on file,
// from an email on no blocked domain. decided_at is the proof: only decide() stamps it, and the
// work-email domain's approval never does, nor touches a row that has it. A domain can approve an
// application whose licence was typed and never checked, and one approved before 2026-11-06 carries
// no domain mark either (security review, 2026-11-14), so the absence of a mark proves nothing. The
// cost: an approval from before 2026-10-27, when decisions began to be dated, has no date and cannot
// send until it is decided again, on /admin or with the script. A row read without the column is
// undefined, so it fails closed. The shared demo login is refused by its domain, whatever its row says.
export function canSendPhotos(application, email, blockedDomains) {
  const domain = String(email ?? '').toLowerCase().split('@').pop();
  return application?.status === 'approved' && application.decided_at != null
    && Boolean(application.licence_no?.trim()) && !blockedDomains.includes(domain);
}

// The box a registration names. A registration can be on two products, so one of them, by a lateral
// LIMIT 1: a plain join would list the photo twice.
const BOX = `LEFT JOIN LATERAL (
    SELECT p.brand, p.product_id, r.presentation
      FROM medguard.product_registrations r JOIN medguard.products p ON p.product_id = r.product_id
     WHERE r.ref = s.ref AND r.kind IN ('fda-ph', 'hsa')
     ORDER BY p.product_id LIMIT 1) box ON true`;

// The row is written first, naming the object it will hold, so the day's allowance is counted in one
// statement; the object follows, and if it cannot be stored the row goes and uses no allowance.
export async function submitPhoto(pg, bucket, { ref, userId, image, dailyMax, log }) {
  const { rows: [box] } = await pg.query(
    `SELECT EXISTS (SELECT 1 FROM medguard.product_registrations WHERE ref = $1 AND kind IN ('fda-ph', 'hsa')) AS registered,
            EXISTS (SELECT 1 FROM medguard.product_photos WHERE ref = $1) AS published`,
    [ref]
  );
  if (!box.registered) throw refusal(404, 'That number is not a Philippine or Singapore registration.');
  if (box.published) throw refusal(409, 'This box already has a photo.');

  const objectPath = `photo-submissions/${randomUUID()}.jpg`;
  let rows;
  try {
    // ponytail: two sends at the same moment can both pass the count, one over the day's limit; the
    // burst limit keeps that to a handful. A lock per account is the fix if it ever matters.
    ({ rows } = await pg.query(
      `INSERT INTO medguard.photo_submissions (ref, user_id, object_path)
       SELECT $1, $2, $3
        WHERE (SELECT count(*) FROM medguard.photo_submissions
                WHERE user_id = $2 AND submitted_at > now() - interval '1 day') < $4
       RETURNING submission_id`,
      [ref, userId, objectPath, dailyMax]
    ));
  } catch (err) {
    if (err.code === '23505') throw refusal(409, 'A photo of this box is already waiting for review.');
    throw err;
  }
  if (!rows.length) throw refusal(429, "You have sent today's limit of photos. Try again tomorrow.");
  const submissionId = rows[0].submission_id;

  try {
    await bucket.file(objectPath).save(image, { contentType: 'image/jpeg', resumable: false });
  } catch (err) {
    log.warn({ err, ref }, 'a sent photo could not be stored');
    await pg.query('DELETE FROM medguard.photo_submissions WHERE submission_id = $1', [submissionId]);
    throw refusal(502, 'The photo could not be stored. Try again.');
  }
  return { submissionId: Number(submissionId) };
}

// The caller's own photos, newest first, with what became of each.
export async function listOwnSubmissions(pg, userId) {
  const { rows } = await pg.query(
    `SELECT s.submission_id, s.ref, box.brand, box.presentation, s.status, s.decision_reason AS reason, s.submitted_at
       FROM medguard.photo_submissions s
       ${BOX}
      WHERE s.user_id = $1
      ORDER BY s.submitted_at DESC, s.submission_id DESC`,
    [userId]
  );
  return rows.map((r) => ({
    submissionId: Number(r.submission_id), ref: r.ref, brand: r.brand, presentation: r.presentation, status: r.status,
    reason: r.reason, submittedAt: r.submitted_at,
  }));
}

// The photos waiting for the administrator, oldest first, each with who sent it.
export async function listWaitingSubmissions(pg) {
  const { rows } = await pg.query(
    `SELECT s.submission_id, s.ref, box.brand, box.product_id, box.presentation, s.submitted_at,
            ph.full_name, ph.profession, ph.licence_no
       FROM medguard.photo_submissions s
       LEFT JOIN medguard.pharmacists ph ON ph.user_id = s.user_id
       ${BOX}
      WHERE s.status = 'pending'
      ORDER BY s.submitted_at, s.submission_id`
  );
  return rows.map((r) => ({
    submissionId: Number(r.submission_id), ref: r.ref, brand: r.brand, productId: r.product_id, presentation: r.presentation,
    submittedAt: r.submitted_at, fullName: r.full_name, profession: r.profession, licenceNo: r.licence_no,
  }));
}

// The waiting image itself, for the administrator's eyes only.
export async function submissionImage(pg, bucket, submissionId) {
  const { rows: [row] } = await pg.query(
    'SELECT object_path FROM medguard.photo_submissions WHERE submission_id = $1', [submissionId]);
  if (!row) throw refusal(404, 'Photo not found');
  const gone = refusal(404, 'This image is no longer stored.');
  if (!row.object_path) throw gone;
  try {
    const [image] = await bucket.file(row.object_path).download();
    return image;
  } catch (err) {
    if (err.code === 404) throw gone;
    throw err;
  }
}

// The objects of an account's waiting photos, read before the account goes, since its rows cascade.
export async function privateObjectsOf(pg, userId) {
  const { rows } = await pg.query(
    'SELECT object_path FROM medguard.photo_submissions WHERE user_id = $1 AND object_path IS NOT NULL', [userId]);
  return rows.map((r) => r.object_path);
}

// The row, locked for the decision: a second press, or another tab, waits here and then finds it
// decided. Throws 404 or 409. Given a userId it must be that account's row, and someone else's is
// the same 404 as none.
async function lockWaiting(client, submissionId, userId = null) {
  const { rows: [row] } = await client.query(
    `SELECT ref, object_path, status FROM medguard.photo_submissions
      WHERE submission_id = $1 AND ($2::int IS NULL OR user_id = $2) FOR UPDATE`,
    [submissionId, userId]);
  if (!row) throw refusal(404, 'Photo not found');
  if (row.status !== 'pending') throw refusal(409, 'This photo has already been reviewed.');
  return row;
}

// Copy to a new public object, then publish it and close the row in one transaction, then delete the
// private object and any photo it replaced. Before the commit, any failure rolls back and deletes the
// copy, so the photo keeps waiting and an earlier public photo stays.
export async function approveSubmission(pg, bucket, { submissionId, adminUid, log }) {
  const client = await (pg.pool ?? pg).connect();
  const publicPath = `medicine-photos/${randomUUID()}.jpg`;
  let copied = false;
  let found;
  let row;
  try {
    await client.query('BEGIN');
    found = await lockWaiting(client, submissionId);
    try {
      await bucket.file(found.object_path).copy(publicPath, { contentType: 'image/jpeg', cacheControl: CACHE_CONTROL });
    } catch (err) {
      log.warn({ err, submissionId }, 'a sent photo could not be copied');
      throw refusal(502, 'The photo could not be published. Try again.');
    }
    copied = true;
    row = await publishObject(client, { ref: found.ref, objectPath: publicPath, credit: CREDIT, adminUid });
    await client.query(
      `UPDATE medguard.photo_submissions
          SET status = 'approved', object_path = NULL, decided_by = $2, decided_at = now()
        WHERE submission_id = $1`,
      [submissionId, adminUid]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (copied) await deleteQuietly(bucket, publicPath, log);
    throw err;
  } finally {
    client.release();
  }
  await deleteQuietly(bucket, found.object_path, log);
  if (row.old_path) await deleteQuietly(bucket, row.old_path, log);
  return { ...row, object_path: publicPath };
}

// The image goes first, an image already gone counting as deleted; only then is the decision
// recorded. If it cannot be deleted, nothing changes and the administrator is told (502).
export async function rejectSubmission(pg, bucket, { submissionId, reason = null, adminUid, log }) {
  const client = await (pg.pool ?? pg).connect();
  try {
    await client.query('BEGIN');
    const found = await lockWaiting(client, submissionId);
    try {
      await bucket.file(found.object_path).delete({ ignoreNotFound: true });
    } catch (err) {
      log.warn({ err, submissionId }, 'a sent photo could not be deleted');
      throw refusal(502, 'The photo could not be deleted. Try again.');
    }
    await client.query(
      `UPDATE medguard.photo_submissions
          SET status = 'rejected', object_path = NULL, decided_by = $2, decided_at = now(), decision_reason = $3
        WHERE submission_id = $1`,
      [submissionId, adminUid, reason?.trim() || null]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// The sender takes back a photo that is still waiting (owner, 2026-11-14): the image goes first, as
// a rejection's does, then the row, so nothing of it is kept. Someone else's photo is the same 404
// as none. A reviewed photo cannot be withdrawn: a published one no longer names its sender.
// ponytail: a withdrawn photo's row is gone, so it no longer counts toward the day's allowance; the
// burst limit on sending bounds a send-and-withdraw loop. Keeping the row would need a new status
// and a schema change.
export async function withdrawSubmission(pg, bucket, { submissionId, userId, log }) {
  const client = await (pg.pool ?? pg).connect();
  try {
    await client.query('BEGIN');
    const found = await lockWaiting(client, submissionId, userId);
    try {
      await bucket.file(found.object_path).delete({ ignoreNotFound: true });
    } catch (err) {
      log.warn({ err, submissionId }, 'a withdrawn photo could not be deleted');
      throw refusal(502, 'The photo could not be deleted. Try again.');
    }
    await client.query('DELETE FROM medguard.photo_submissions WHERE submission_id = $1', [submissionId]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export const ACCESS_ENDED_REASON = 'Professional access ended before this photo was reviewed.';

// A waiting photo stands on the strength of a checked licence, so when the administrator rejects or
// revokes that access (owner, 2026-11-14) the person's waiting photos are rejected and their images
// deleted, each as the administrator's own rejection is. The decision is already committed, so this
// never throws: a photo that cannot be rejected (storage down, or decided meanwhile) is logged and
// left waiting, and the rest go on. Returns how many were rejected. Published photos stay.
export async function rejectWaitingOf(pg, bucket, { userId, adminUid, log }) {
  let rejected = 0;
  try {
    const { rows } = await pg.query(
      `SELECT submission_id FROM medguard.photo_submissions WHERE user_id = $1 AND status = 'pending' ORDER BY submission_id`,
      [userId]);
    for (const { submission_id: id } of rows) {
      const submissionId = Number(id);
      try {
        await rejectSubmission(pg, bucket, { submissionId, reason: ACCESS_ENDED_REASON, adminUid, log });
        rejected += 1;
      } catch (err) {
        log.warn({ err, submissionId }, 'a waiting photo could not be rejected when access ended; it stays waiting');
      }
    }
  } catch (err) {
    log.warn({ err, userId }, 'the waiting photos of an account could not be listed when access ended');
  }
  return rejected;
}
