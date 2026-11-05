// Box photos: which registered box has which photo, and the objects themselves
// (docs/audit/2026-11-05-medicine-photos-plan.md). Only the API writes to the bucket, and every
// write comes through authenticateAdmin (src/routes/photos.js).
//
// The order of a write is the point here: the row never points at a missing object. A new photo
// gets a fresh object name, the object is stored first, and an old object goes only after the row
// points at the new one. Should a clean-up fail, an object nobody links to is left behind and
// logged, which costs cents; a row pointing at nothing would be a broken photo on a public page.
import { randomUUID } from 'node:crypto';

const CACHE_CONTROL = 'public, max-age=31536000, immutable';

export function photoUrl(bucketName, objectPath) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(objectPath)}?alt=media`;
}

export function isJpeg(buffer) {
  return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

// Imported when first needed, so nothing that never touches a photo loads the storage client.
export async function defaultGetBucket(bucketName) {
  const { getStorage } = await import('firebase-admin/storage');
  return getStorage().bucket(bucketName);
}

export async function listPhotos(pg, bucketName) {
  // ponytail: the whole list each time; filter by refs if it reaches thousands of rows.
  const { rows } = await pg.query('SELECT ref, object_path, credit FROM medguard.product_photos ORDER BY ref');
  return rows.map(({ ref, object_path: objectPath, credit }) => ({ ref, url: photoUrl(bucketName, objectPath), credit }));
}

// A left join, so a photo whose registration has left the register still shows and can be removed.
export async function listPhotosForAdmin(pg, bucketName) {
  const { rows } = await pg.query(
    `SELECT ph.ref, ph.object_path, ph.credit, ph.uploaded_at, r.presentation, r.product_id, p.brand
       FROM medguard.product_photos ph
       LEFT JOIN medguard.product_registrations r ON r.ref = ph.ref AND r.kind IN ('fda-ph', 'hsa')
       LEFT JOIN medguard.products p ON p.product_id = r.product_id
      ORDER BY ph.uploaded_at DESC, ph.ref`
  );
  return rows.map((r) => ({
    ref: r.ref,
    url: photoUrl(bucketName, r.object_path),
    credit: r.credit,
    uploadedAt: r.uploaded_at,
    brand: r.brand,
    productId: r.product_id,
    presentation: r.presentation,
  }));
}

async function deleteQuietly(bucket, objectPath, log) {
  try {
    await bucket.file(objectPath).delete();
  } catch (err) {
    log.warn({ err, objectPath }, 'a photo object could not be deleted');
  }
}

// The row now names this object, and the object it named before goes. `db` is anything with
// `query`, but this is not yet safe in a transaction: it deletes the old object itself, so a rollback
// would leave the row naming a deleted object (the plan's Phase 2 has to change that). The old path
// comes back from one statement, because Postgres 17 cannot return old values.
export async function publishObject(db, bucket, { ref, objectPath, credit, adminUid, log }) {
  const { rows } = await db.query(
    `WITH old AS (SELECT object_path FROM medguard.product_photos WHERE ref = $1)
     INSERT INTO medguard.product_photos (ref, object_path, credit, uploaded_by)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (ref) DO UPDATE SET object_path = EXCLUDED.object_path, credit = EXCLUDED.credit,
       uploaded_by = EXCLUDED.uploaded_by, uploaded_at = now()
     RETURNING ref, credit, uploaded_at, (SELECT object_path FROM old) AS old_path`,
    [ref, objectPath, credit, adminUid]
  );
  const [row] = rows;
  if (row.old_path) await deleteQuietly(bucket, row.old_path, log);
  return row;
}

// null for a number that is not a Philippine or Singapore registration: RxNorm has no box.
export async function savePhoto(pg, bucket, { ref, credit, image, adminUid, log }) {
  const { rows } = await pg.query(
    `SELECT 1 FROM medguard.product_registrations WHERE ref = $1 AND kind IN ('fda-ph', 'hsa') LIMIT 1`,
    [ref]
  );
  if (!rows.length) return null;

  const objectPath = `medicine-photos/${randomUUID()}.jpg`;
  try {
    await bucket.file(objectPath).save(image, {
      contentType: 'image/jpeg',
      resumable: false,
      metadata: { cacheControl: CACHE_CONTROL },
    });
  } catch (err) {
    log.warn({ err, ref }, 'a photo could not be stored');
    throw Object.assign(new Error('The photo could not be stored. Try again.'), { statusCode: 502 });
  }

  try {
    const row = await publishObject(pg, bucket, { ref, objectPath, credit, adminUid, log });
    return { ...row, object_path: objectPath };
  } catch (err) {
    await deleteQuietly(bucket, objectPath, log);
    throw err;
  }
}

export async function removePhoto(pg, bucket, { ref, log }) {
  const { rows } = await pg.query(
    'DELETE FROM medguard.product_photos WHERE ref = $1 RETURNING object_path',
    [ref]
  );
  if (!rows.length) return false;
  await deleteQuietly(bucket, rows[0].object_path, log);
  return true;
}
