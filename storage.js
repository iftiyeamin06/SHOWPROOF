import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

// shortcut: images on local disk (DATA_DIR/uploads). To move to Cloudflare R2,
// replace processImage's writes with S3 PutObject to the same filenames —
// callers only see the returned filename. Thumb name is derived from full name.
export const thumbName = (name) => name.replace(/\.webp$/, '-thumb.webp');
export const thumbOf = (url) => url.replace(/\.webp$/, '-thumb.webp');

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
  await fs.writeFile(path.join(uploadsDir, name), full);
  await fs.writeFile(path.join(uploadsDir, thumbName(name)), thumb);
  return `/uploads/${name}`;
}

export async function processPair(beforeBuf, afterBuf, uploadsDir) {
  const [before_url, after_url] = await Promise.all([
    processImage(beforeBuf, uploadsDir),
    processImage(afterBuf, uploadsDir),
  ]);
  return { before_url, after_url };
}

export async function deleteImages(uploadsDir, ...urls) {
  for (const u of urls) {
    if (!u) continue;
    const base = path.basename(u);
    await fs.unlink(path.join(uploadsDir, base)).catch(() => {});
    await fs.unlink(path.join(uploadsDir, thumbName(base))).catch(() => {});
  }
}
