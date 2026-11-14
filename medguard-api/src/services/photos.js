// Box photos: which registered box has which photo, and the objects themselves
// (docs/audit/2026-11-05-medicine-photos-plan.md). Only the API writes to the bucket, and every
// write to the public path comes through authenticateAdmin (src/routes/photos.js, and the review of
// sent photos in src/routes/photoSubmissions.js).
//
// The order of a write is the point here: the row never points at a missing object. A new photo
// gets a fresh object name, the object is stored first, and an old object goes only after the row
// points at the new one. Should a clean-up fail, an object nobody links to is left behind and
// logged, which costs cents; a row pointing at nothing would be a broken photo on a public page.
import { randomUUID } from 'node:crypto';

export const CACHE_CONTROL = 'public, max-age=31536000, immutable';

export function photoUrl(bucketName, objectPath) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(objectPath)}?alt=media`;
}

export function isJpeg(buffer) {
  return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

// Only APP14 (Adobe, which says how to read the colours) stays of the APPn segments; APP0 (JFIF, where
// a thumbnail can hide), APP1 to APP13 and APP15 (EXIF with any GPS position, XMP, IPTC and the rest)
// and comments go. The reviewer sees the picture, never these, so a sent photo loses them on the
// server, with no image library.
const KEPT_APP = new Set([0xee]);

// The JPEG without its metadata, or null for anything that is not one or whose segments run past
// the end (a segment length under 2 included). Every marker is walked, the segments of the header and
// those between scans too; the data of a scan is copied as it is, up to the next real marker, and
// nothing is kept after the end-of-image marker, so a photo carries no EXIF or video placed there.
export function stripJpegMetadata(buffer) {
  if (!isJpeg(buffer)) return null;
  const kept = [buffer.subarray(0, 2)];
  let i = 2;
  let scanned = false;
  while (i + 1 < buffer.length) {
    if (buffer[i] !== 0xff) return null;
    const marker = buffer[i + 1];
    if (marker === 0xff) { i += 1; continue; } // a fill byte before a marker
    if (marker === 0xd9) return Buffer.concat([...kept, buffer.subarray(i, i + 2)]);
    if (i + 4 > buffer.length) return null;
    const end = i + 2 + buffer.readUInt16BE(i + 2);
    if (end < i + 4 || end > buffer.length) return null;
    const app = marker >= 0xe0 && marker <= 0xef;
    if (app ? KEPT_APP.has(marker) : marker !== 0xfe) kept.push(buffer.subarray(i, end));
    i = end;
    if (marker === 0xda) {
      // The scan's data: an FF followed by 00, a restart marker D0 to D7 or another FF belongs to it.
      scanned = true;
      let j = i;
      while (j < buffer.length) {
        const next = buffer[j + 1];
        if (buffer[j] === 0xff && next !== undefined && next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break;
        j += 1;
      }
      kept.push(buffer.subarray(i, j));
      i = j;
    }
  }
  return scanned ? Buffer.concat(kept) : null;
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

export async function deleteQuietly(bucket, objectPath, log) {
  try {
    await bucket.file(objectPath).delete();
  } catch (err) {
    log.warn({ err, objectPath }, 'a photo object could not be deleted');
  }
}

// The row now names this object. `db` is anything with `query`, a transaction's client included:
// it deletes nothing, and returns `old_path`, the object the row named before, for the caller to
// delete once its own write is durable, so a rollback never leaves the row naming a deleted object.
// The old path comes back from one statement, because Postgres 17 cannot return old values.
export async function publishObject(db, { ref, objectPath, credit, adminUid }) {
  const { rows } = await db.query(
    `WITH old AS (SELECT object_path FROM medguard.product_photos WHERE ref = $1)
     INSERT INTO medguard.product_photos (ref, object_path, credit, uploaded_by)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (ref) DO UPDATE SET object_path = EXCLUDED.object_path, credit = EXCLUDED.credit,
       uploaded_by = EXCLUDED.uploaded_by, uploaded_at = now()
     RETURNING ref, credit, uploaded_at, (SELECT object_path FROM old) AS old_path`,
    [ref, objectPath, credit, adminUid]
  );
  return rows[0];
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

  let row;
  try {
    row = await publishObject(pg, { ref, objectPath, credit, adminUid });
  } catch (err) {
    await deleteQuietly(bucket, objectPath, log);
    throw err;
  }
  if (row.old_path) await deleteQuietly(bucket, row.old_path, log);
  return { ...row, object_path: objectPath };
}

// The object goes first, and an object already gone counts as deleted; the row goes only after.
// A storage failure answers 502 with nothing changed, so the administrator is told: until
// 2026-11-14 the row went first, and a failed clean-up answered success with the image still public.
export async function removePhoto(pg, bucket, { ref, log }) {
  const { rows } = await pg.query('SELECT object_path FROM medguard.product_photos WHERE ref = $1', [ref]);
  if (!rows.length) return false;
  try {
    await bucket.file(rows[0].object_path).delete({ ignoreNotFound: true });
  } catch (err) {
    log.warn({ err, ref }, 'a photo could not be deleted');
    throw Object.assign(new Error('The photo could not be deleted. Try again.'), { statusCode: 502 });
  }
  // The path read above too: a photo replaced meanwhile has a new row and object, and both stay.
  await pg.query('DELETE FROM medguard.product_photos WHERE ref = $1 AND object_path = $2', [ref, rows[0].object_path]);
  return true;
}
