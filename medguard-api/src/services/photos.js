// Order matters: the object is stored before the row points at it, and an old object goes only
// after. An orphan object costs cents; a dangling row is a broken photo.
import { randomUUID } from 'node:crypto';

export const CACHE_CONTROL = 'public, max-age=31536000, immutable';

export function photoUrl(bucketName, objectPath) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(objectPath)}?alt=media`;
}

export function isJpeg(buffer) {
  return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

// Only APP14 (colour info) is kept; JFIF thumbnails, EXIF (GPS), XMP, IPTC and comments go.
const KEPT_APP = new Set([0xee]);

// Null for anything that is not a JPEG or whose segments overrun. Nothing after end-of-image is
// kept.
export function stripJpegMetadata(buffer) {
  if (!isJpeg(buffer)) return null;
  const kept = [buffer.subarray(0, 2)];
  let i = 2;
  let scanned = false;
  while (i + 1 < buffer.length) {
    if (buffer[i] !== 0xff) return null;
    const marker = buffer[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    if (marker === 0xd9) return Buffer.concat([...kept, buffer.subarray(i, i + 2)]);
    // Standalone markers have no length, and none belongs outside a scan.
    if (marker <= 0x01 || (marker >= 0xd0 && marker <= 0xd8)) return null;
    if (i + 4 > buffer.length) return null;
    const end = i + 2 + buffer.readUInt16BE(i + 2);
    if (end < i + 4 || end > buffer.length) return null;
    const app = marker >= 0xe0 && marker <= 0xef;
    if (app ? KEPT_APP.has(marker) : marker !== 0xfe) kept.push(buffer.subarray(i, end));
    i = end;
    if (marker === 0xda) {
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

// Lazy, so nothing that never touches a photo loads the storage client.
export async function defaultGetBucket(bucketName) {
  const { getStorage } = await import('firebase-admin/storage');
  return getStorage().bucket(bucketName);
}

export async function listPhotos(pg, bucketName) {
  // ponytail: the whole list each time; filter by refs if it reaches thousands of rows.
  const { rows } = await pg.query('SELECT ref, object_path, credit FROM medguard.product_photos ORDER BY ref');
  return rows.map(({ ref, object_path: objectPath, credit }) => ({ ref, url: photoUrl(bucketName, objectPath), credit }));
}

// A left join, so a photo whose registration left the register can still be removed; LIMIT 1, so a
// registration on two products lists its photo once.
export async function listPhotosForAdmin(pg, bucketName) {
  const { rows } = await pg.query(
    `SELECT ph.ref, ph.object_path, ph.credit, ph.uploaded_at, box.presentation, box.product_id, box.brand
       FROM medguard.product_photos ph
       LEFT JOIN LATERAL (
         SELECT r.presentation, r.product_id, p.brand
           FROM medguard.product_registrations r JOIN medguard.products p ON p.product_id = r.product_id
          WHERE r.ref = ph.ref AND r.kind IN ('fda-ph', 'hsa')
          ORDER BY p.product_id LIMIT 1) box ON true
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

// Returns old_path for the caller to delete once its write is durable, so a rollback never names a
// deleted object.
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

// Object first: a storage failure answers 502 with nothing changed.
export async function removePhoto(pg, bucket, { ref, log }) {
  const { rows } = await pg.query('SELECT object_path FROM medguard.product_photos WHERE ref = $1', [ref]);
  if (!rows.length) return false;
  try {
    await bucket.file(rows[0].object_path).delete({ ignoreNotFound: true });
  } catch (err) {
    log.warn({ err, ref }, 'a photo could not be deleted');
    throw Object.assign(new Error('The photo could not be deleted. Try again.'), { statusCode: 502 });
  }
  await pg.query('DELETE FROM medguard.product_photos WHERE ref = $1 AND object_path = $2', [ref, rows[0].object_path]);
  return true;
}
