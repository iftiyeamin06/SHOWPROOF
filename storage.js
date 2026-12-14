import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

// Two backends behind one interface:
// - Cloudflare R2 (S3-compatible) when R2_* credentials are set — production.
// - Local disk under uploadsDir otherwise — local dev, zero setup.
// URLs handed to callers: R2_PUBLIC_BASE_URL/<name> when set (public bucket or
// custom domain), else /uploads/<name> (local file, or proxied from R2 by the
// server route when the bucket is private). Thumb name derived from full name.
// shortcut: same dual-backend pattern as db.js; drop local branch once R2-only.
export const thumbName = (name) => name.replace(/\.webp$/, '-thumb.webp');
export const thumbOf = (url) => url.replace(/\.webp$/, '-thumb.webp');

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
  if (R2) {
    const keys = keyed.flatMap((k) => [k, thumbName(k)]);
    await Promise.allSettled(keys.map((Key) => s3().send(new DeleteObjectCommand({ Bucket: R2.bucket, Key }))));
    return;
  }
  for (const base of keyed) {
    await fs.unlink(path.join(uploadsDir, base)).catch(() => {});
    await fs.unlink(path.join(uploadsDir, thumbName(base))).catch(() => {});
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
