import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

// Three backends behind one interface, in priority order:
// - Cloudflare R2 (S3-compatible) when R2_* credentials are set.
// - Neon Postgres BYTEA blobs when running on Postgres without R2 (no card
//   needed; images persist in the DB up to its storage quota).
// - Local disk under uploadsDir otherwise — local dev, zero setup.
// URLs handed to callers: R2_PUBLIC_BASE_URL/<name> when set (public bucket or
// custom domain), else /uploads/<name> (disk file, DB blob, or proxied from R2
// by the server route when the bucket is private). Thumb name derived from name.
export const thumbName = (name) => name.replace(/\.webp$/, '-thumb.webp');
export const thumbOf = (url) => url.replace(/\.webp$/, '-thumb.webp');

// Set by server.js after createDb() so the Postgres-blob backend can use the
// shared adapter. Null in local-disk mode.
let DB = null;
export function setDb(db) { DB = db; }
const blobMode = () => DB?.mode === 'postgres';

const R2 = (process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID &&
  process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET)
  ? {
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      bucket: process.env.R2_BUCKET,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
    }
  : null;

let client;
const s3 = () => (client ??= new S3Client({ region: 'auto', endpoint: R2.endpoint, credentials: R2.credentials }));
const urlFor = (name) =>
  R2 && process.env.R2_PUBLIC_BASE_URL
    ? `${process.env.R2_PUBLIC_BASE_URL.replace(/\/$/, '')}/${name}`
    : `/uploads/${name}`;

async function processImage(buffer, uploadsDir) {
  // rotate() applies EXIF orientation; output carries no EXIF (geo stripped).
  // Non-image buffers throw here — that is the real file-type validation.
  const full = await sharp(buffer).rotate()
    .resize({ width: 1600, withoutEnlargement: true })
    .webp({ quality: 72 }).toBuffer();
  const thumb = await sharp(buffer).rotate()
    .resize({ width: 480, withoutEnlargement: true })
    .webp({ quality: 60 }).toBuffer();
  const name = `${crypto.randomUUID()}.webp`;
  if (R2) {
    await Promise.all([
      s3().send(new PutObjectCommand({ Bucket: R2.bucket, Key: name, Body: full, ContentType: 'image/webp' })),
      s3().send(new PutObjectCommand({ Bucket: R2.bucket, Key: thumbName(name), Body: thumb, ContentType: 'image/webp' })),
    ]);
  } else if (blobMode()) {
    await DB.run('INSERT INTO images (key, data) VALUES (?,?)', [name, full]);
    await DB.run('INSERT INTO images (key, data) VALUES (?,?)', [thumbName(name), thumb]);
  } else {
    await fs.mkdir(uploadsDir, { recursive: true });
    await fs.writeFile(path.join(uploadsDir, name), full);
    await fs.writeFile(path.join(uploadsDir, thumbName(name)), thumb);
  }
  return urlFor(name);
}

export async function processPair(beforeBuf, afterBuf, uploadsDir) {
  const [before_url, after_url] = await Promise.all([
    processImage(beforeBuf, uploadsDir),
    processImage(afterBuf, uploadsDir),
  ]);
  return { before_url, after_url };
}

export async function deleteImages(uploadsDir, ...urls) {
  const keyed = urls.filter(Boolean).map((u) => path.basename(new URL(u, 'http://x').pathname));
  const keys = keyed.flatMap((k) => [k, thumbName(k)]);
  if (R2) {
    await Promise.allSettled(keys.map((Key) => s3().send(new DeleteObjectCommand({ Bucket: R2.bucket, Key }))));
  }
  if (blobMode()) {
    await Promise.allSettled(keys.map((k) => DB.run('DELETE FROM images WHERE key=?', [k])));
  }
  if (!R2 && !blobMode()) {
    for (const base of keyed) {
      await fs.unlink(path.join(uploadsDir, base)).catch(() => {});
      await fs.unlink(path.join(uploadsDir, thumbName(base))).catch(() => {});
    }
  }
}

// Serve a Postgres blob image (checked even in R2 mode so pre-R2 images keep working).
export async function serveBlobImage(file, res) {
  if (!blobMode()) return false;
  try {
    const row = await DB.get('SELECT data FROM images WHERE key=?', [path.basename(file)]);
    if (!row?.data) return false;
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.send(Buffer.from(row.data));
    return true;
  } catch {
    return false;
  }
}

// Stream a private-bucket object through the app (used when no public base URL).
export async function serveR2Image(file, res) {
  if (!R2) return false;
  try {
    const out = await s3().send(new GetObjectCommand({ Bucket: R2.bucket, Key: path.basename(file) }));
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    out.Body.pipe(res);
    return true;
  } catch {
    return false;
  }
}
