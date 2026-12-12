import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MAX_PROPOSAL_PHOTOS } from '@atlas/contracts';
import type { Pool } from 'pg';
import sharp from 'sharp';

export const MEDIA_SERVICE = Symbol('atlas.media');
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type ImageType = { contentType: 'image/jpeg' | 'image/png' | 'image/webp'; ext: string };

/** Identify an image by its magic bytes; the declared Content-Type is never trusted. */
export function detectImage(bytes: Buffer): ImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: 'image/jpeg', ext: 'jpg' };
  }
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { contentType: 'image/png', ext: 'png' };
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return { contentType: 'image/webp', ext: 'webp' };
  }
  return null;
}

/**
 * A photo (`<uuid>.webp`, max 1600 px), its small variant (`<uuid>-640.webp`, made at upload) or
 * a variant made on first request: `<uuid>-1080.webp` for phone screens, `<uuid>-320.webp` for
 * thumbnails.
 */
export const MEDIA_FILE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:-640|-1080|-320)?\.(jpg|png|webp)$/;
const SMALL_SUFFIX = '-640';
/** Variants made on first request from the photo: suffix → width and height limit. */
export const ON_REQUEST_SIZES: Readonly<Record<string, number>> = { '-1080': 1080, '-320': 320 };
/** The on-request variant a file name asks for (`-1080.webp` or `-320.webp`), if any. */
export const onRequestSuffix = (file: string) =>
  Object.keys(ON_REQUEST_SIZES).find((suffix) => file.endsWith(`${suffix}.webp`)) ?? null;
const isVariant = (file: string) => /-(640|1080|320)\.\w+$/.test(file);

export const contentTypeFor = (file: string) =>
  file.endsWith('.png') ? 'image/png' : file.endsWith('.webp') ? 'image/webp' : 'image/jpeg';

/** Files stored for a photo URL: `/media/<id>.webp` → the photo and its small variant. */
export function mediaFilesFor(imageUrl: string | null | undefined): string[] {
  const file = /^\/media\/([^/]+)$/.exec(imageUrl ?? '')?.[1];
  if (file === undefined || !MEDIA_FILE_PATTERN.test(file) || isVariant(file)) {
    return [];
  }
  return [
    file,
    file.replace(/\.(\w+)$/, `${SMALL_SUFFIX}.$1`),
    ...Object.keys(ON_REQUEST_SIZES).map((suffix) => file.replace(/\.(\w+)$/, `${suffix}.webp`)),
  ];
}

/** Small variant name for a photo file, or null when the file already is one. */
export const smallVariantOf = (file: string) =>
  isVariant(file) ? null : file.replace(/\.(\w+)$/, `${SMALL_SUFFIX}.$1`);

/**
 * Where photo files live: a disk directory (the VPS) or the database (serverless deployments
 * without a persistent disk). File names are random UUIDs, checked against MEDIA_FILE_PATTERN.
 */
export interface MediaStore {
  /** Stores a file that nothing references yet (an upload before its database commit). */
  stage(file: string, bytes: Buffer): Promise<void>;
  /** Makes a staged file visible under its name. */
  publish(file: string): Promise<void>;
  /** Stores a file directly. */
  put(file: string, bytes: Buffer): Promise<void>;
  /** Deletes a file and any staged copy; missing files are ignored. */
  remove(file: string): Promise<void>;
  /** The file's bytes, or null when there is none. */
  read(file: string): Promise<Buffer | null>;
}

const checkedName = (file: string) => {
  if (!MEDIA_FILE_PATTERN.test(file)) throw new Error('Invalid media file name');
  return file;
};

/** Photos on disk: staged as `<name>.partial`, then renamed so a published file is complete. */
export class DiskMediaStore implements MediaStore {
  public constructor(public readonly directory: string) {}

  private path(file: string) {
    return join(this.directory, checkedName(file));
  }
  public async stage(file: string, bytes: Buffer): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    await writeFile(`${this.path(file)}.partial`, bytes, { mode: 0o640 });
  }
  public async publish(file: string): Promise<void> {
    await rename(`${this.path(file)}.partial`, this.path(file));
  }
  public async put(file: string, bytes: Buffer): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    await writeFile(this.path(file), bytes, { mode: 0o640 });
  }
  public async remove(file: string): Promise<void> {
    await rm(`${this.path(file)}.partial`, { force: true });
    await rm(this.path(file), { force: true });
  }
  public async read(file: string): Promise<Buffer | null> {
    if (!MEDIA_FILE_PATTERN.test(file)) return null;
    try {
      return await readFile(this.path(file));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }
}

/**
 * Photos in the database (migration 000049), for serverless deployments. A staged file is
 * already stored under its final, random name: nothing points to it until the upload commits,
 * and a failed upload removes it.
 */
export class DatabaseMediaStore implements MediaStore {
  public constructor(private readonly pool: Pool) {}

  public async stage(file: string, bytes: Buffer): Promise<void> {
    await this.put(file, bytes);
  }
  public async publish(): Promise<void> {}
  public async put(file: string, bytes: Buffer): Promise<void> {
    await this.pool.query(
      `INSERT INTO platform.media_files (file, bytes) VALUES ($1, $2)
       ON CONFLICT (file) DO UPDATE SET bytes = EXCLUDED.bytes`,
      [checkedName(file), bytes],
    );
  }
  public async remove(file: string): Promise<void> {
    await this.pool.query('DELETE FROM platform.media_files WHERE file = $1', [checkedName(file)]);
  }
  public async read(file: string): Promise<Buffer | null> {
    if (!MEDIA_FILE_PATTERN.test(file)) return null;
    const found = await this.pool.query<{ bytes: Buffer }>(
      'SELECT bytes FROM platform.media_files WHERE file = $1',
      [file],
    );
    return found.rows[0]?.bytes ?? null;
  }
}

/**
 * Deletes a removed or replaced photo for good (both sizes). Photos are served as stored, never
 * through a cache that would outlive the file, so a takedown is effective immediately.
 */
export async function deleteMediaFiles(
  store: MediaStore,
  imageUrl: string | null | undefined,
): Promise<void> {
  await Promise.all(mediaFilesFor(imageUrl).map((file) => store.remove(file)));
}

export type NormalizedImage = { large: Buffer; small: Buffer };

/**
 * Re-encodes an upload to WebP in two sizes (1600 px for product pages, 640 px for cards and
 * thumbnails), EXIF orientation applied and all metadata such as GPS location stripped.
 * `maxPixels` also caps the large copy's area (proposal photos stay under 2 megapixels).
 * Returns null for undecodable or oversized (pixel-bomb) images.
 */
export async function normalizeImage(
  bytes: Buffer,
  maxPixels?: number,
): Promise<NormalizedImage | null> {
  try {
    const source = sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' }).rotate();
    let side = 1600;
    if (maxPixels !== undefined) {
      const { width = 0, height = 0 } = await source.metadata();
      if (width === 0 || height === 0) return null;
      // A box of `side` keeps the long edge at `side` and the area within maxPixels.
      side = Math.min(
        side,
        Math.floor(Math.max(width, height) * Math.sqrt(maxPixels / (width * height))),
      );
    }
    const [large, small] = await Promise.all([
      source
        .clone()
        .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer(),
      source
        .clone()
        .resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer(),
    ]);
    return { large, small };
  } catch {
    return null;
  }
}

/** A smaller WebP (`side` px box) made from a stored photo, or null when undecodable. */
export async function resizedImage(bytes: Buffer, side: number): Promise<Buffer | null> {
  try {
    return await sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' })
      .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    return null;
  }
}

export const WEBP: ImageType = { contentType: 'image/webp', ext: 'webp' };

/** Store logos: a centred 512 px square WebP, orientation applied and metadata stripped. */
export async function normalizeLogo(bytes: Buffer): Promise<Buffer | null> {
  try {
    return await sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: 512, height: 512, fit: 'cover', position: 'centre' })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    return null;
  }
}

/** `<uuid>-share.jpg`: the JPEG copy of a stored photo, for link previews. */
export const SHARE_FILE_PATTERN =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-share\.jpg$/;

/**
 * Link previews (WhatsApp, Facebook) do not all read WebP: a JPEG copy, at most 1200 px, on a
 * white background. Null for undecodable input.
 */
export async function shareJpeg(bytes: Buffer): Promise<Buffer | null> {
  try {
    return await sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' })
      .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  } catch {
    return null;
  }
}

export type AttachOutcome = 'ATTACHED' | 'NOT_FOUND' | 'SELLER_NOT_APPROVED' | 'LIMIT_REACHED';

/** Extra photos a product may show after its cover. */
export const MAX_GALLERY_PHOTOS = 7;

/** Photo URL for a stored photo row. */
export const mediaUrl = (id: string, contentType: string) =>
  `/media/${id}.${contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg'}`;

/** The photo id in a `/media/<uuid>.<ext>` URL, or null. */
export const mediaIdOf = (imageUrl: string | null | undefined) =>
  /^\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(?:jpg|png|webp)$/.exec(
    imageUrl ?? '',
  )?.[1] ?? null;

/**
 * Takes an extra photo out of a product's gallery and deletes its files. `sellerId` limits it
 * to the submitting seller; null is a staff takedown. Returns the removed URL, or null.
 */
export async function removeGalleryPhoto(
  pool: Pool,
  store: MediaStore | null,
  input: {
    productId: string;
    mediaId: string;
    sellerId: string | null;
    actor: { type: 'seller_user' | 'staff'; id: string };
    correlationId: string;
  },
): Promise<string | null> {
  const removed = await pool.query<{ content_type: string }>(
    `UPDATE catalog.product_media pm SET in_gallery = false, removed_at = clock_timestamp()
     WHERE pm.id = $1 AND pm.product_id = $2 AND pm.in_gallery
       AND ($3::uuid IS NULL OR EXISTS (
         SELECT 1 FROM catalog.product_submissions ps
         WHERE ps.product_id = pm.product_id AND ps.seller_id = $3 AND ps.status = 'APPROVED'
           AND ps.revision_of_submission_id IS NULL))
     RETURNING pm.content_type`,
    [input.mediaId, input.productId, input.sellerId],
  );
  const row = removed.rows[0];
  if (row === undefined) return null;
  const url = mediaUrl(input.mediaId, row.content_type);
  await pool.query(
    `INSERT INTO platform.audit_events
       (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
        correlation_id, before_data)
     VALUES ($1, $2, $3, 'product.gallery_photo_removed', 'SUCCEEDED', 'product', $4, $5, $6)`,
    [
      input.actor.type,
      input.actor.id,
      JSON.stringify(
        input.sellerId === null ? { type: 'GLOBAL' } : { type: 'SELLER', id: input.sellerId },
      ),
      input.productId,
      input.correlationId,
      JSON.stringify({ mediaId: input.mediaId, imageUrl: url }),
    ],
  );
  // A removal or takedown makes the photo unavailable, not just unlinked.
  if (store !== null) await deleteMediaFiles(store, url);
  return url;
}

/** Stores product photos (disk or database) and records them; only the submitting seller may upload. */
export class ProductMediaService {
  public constructor(
    private readonly pool: Pool,
    public readonly store: MediaStore,
  ) {}

  /**
   * Replaces an approved seller's store logo (audited); the previous file is deleted.
   * Returns null when the seller is not approved.
   */
  public async setSellerLogo(input: {
    sellerId: string;
    userId: string;
    bytes: Buffer;
    correlationId: string;
  }): Promise<string | null> {
    const file = `${randomUUID()}.webp`;
    const logoUrl = `/media/${file}`;
    await this.store.put(file, input.bytes);
    let previous: string | null;
    try {
      const updated = await this.pool.query<{ previous: string | null }>(
        `WITH old AS (SELECT id, logo_url FROM sellers.sellers
                      WHERE id = $1 AND status = 'APPROVED' FOR UPDATE)
         UPDATE sellers.sellers s SET logo_url = $2 FROM old WHERE s.id = old.id
         RETURNING old.logo_url AS previous`,
        [input.sellerId, logoUrl],
      );
      if (updated.rowCount !== 1) {
        await this.store.remove(file);
        return null;
      }
      previous = updated.rows[0]?.previous ?? null;
    } catch (error) {
      await this.store.remove(file);
      throw error;
    }
    await this.auditLogo(input.sellerId, input.userId, input.correlationId, previous, logoUrl);
    await deleteMediaFiles(this.store, previous);
    return logoUrl;
  }

  /** Removes the store logo; false when there was none. */
  public async removeSellerLogo(sellerId: string, userId: string, correlationId: string) {
    const updated = await this.pool.query<{ previous: string }>(
      `WITH old AS (SELECT id, logo_url FROM sellers.sellers
                    WHERE id = $1 AND logo_url IS NOT NULL FOR UPDATE)
       UPDATE sellers.sellers s SET logo_url = NULL FROM old WHERE s.id = old.id
       RETURNING old.logo_url AS previous`,
      [sellerId],
    );
    const previous = updated.rows[0]?.previous;
    if (previous === undefined) return false;
    await this.auditLogo(sellerId, userId, correlationId, previous, null);
    await deleteMediaFiles(this.store, previous);
    return true;
  }

  private async auditLogo(
    sellerId: string,
    userId: string,
    correlationId: string,
    before: string | null,
    after: string | null,
  ) {
    await this.pool.query(
      `INSERT INTO platform.audit_events
         (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
          correlation_id, before_data, after_data)
       VALUES ('seller_user', $1, $2, 'seller.logo_changed', 'SUCCEEDED', 'seller', $3, $4, $5, $6)`,
      [
        userId,
        JSON.stringify({ type: 'SELLER', id: sellerId }),
        sellerId,
        correlationId,
        JSON.stringify({ logoUrl: before }),
        JSON.stringify({ logoUrl: after }),
      ],
    );
  }

  /** Only the submitting seller may reset their product to the placeholder image. */
  public async removeOwnPhoto(
    productId: string,
    sellerId: string,
    userId: string,
    correlationId: string,
  ): Promise<boolean> {
    const updated = await this.pool.query<{ previous: string }>(
      `WITH old AS (
         SELECT p.id, p.image_url FROM catalog.products p
         JOIN catalog.product_submissions ps ON ps.product_id = p.id
         WHERE p.id = $1 AND ps.seller_id = $2 AND ps.status = 'APPROVED'
           AND ps.revision_of_submission_id IS NULL AND p.image_url LIKE '/media/%'
         FOR UPDATE OF p)
       UPDATE catalog.products p SET image_url = '/assets/product-placeholder.svg'
       FROM old WHERE p.id = old.id
       RETURNING old.image_url AS previous`,
      [productId, sellerId],
    );
    const previous = updated.rows[0]?.previous;
    if (previous === undefined) return false;
    await this.pool.query(
      `INSERT INTO platform.audit_events
         (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
          correlation_id, before_data)
       VALUES ('seller_user', $1, $2, 'product.photo_removed', 'SUCCEEDED', 'product', $3, $4, $5)`,
      [
        userId,
        JSON.stringify({ type: 'SELLER', id: sellerId }),
        productId,
        correlationId,
        JSON.stringify({ imageUrl: previous }),
      ],
    );
    await deleteMediaFiles(this.store, previous);
    return true;
  }

  public removeGalleryPhoto(input: {
    productId: string;
    mediaId: string;
    sellerId: string;
    userId: string;
    correlationId: string;
  }): Promise<string | null> {
    return removeGalleryPhoto(this.pool, this.store, {
      ...input,
      actor: { type: 'seller_user', id: input.userId },
    });
  }

  /**
   * Makes an extra photo the cover. A previous seller-uploaded cover moves into the gallery
   * in its place, so no photo is lost; the gallery size does not change.
   */
  public async makeCover(input: {
    productId: string;
    mediaId: string;
    sellerId: string;
    userId: string;
    correlationId: string;
    /** Staff changing the cover from Admin are recorded as staff (owner, 2026-12-11). */
    actorType?: 'seller_user' | 'staff';
  }): Promise<string | null> {
    const client = await this.pool.connect();
    let broken = false;
    try {
      await client.query('BEGIN');
      const found = await client.query<{ content_type: string; previous: string }>(
        `SELECT pm.content_type, p.image_url AS previous
         FROM catalog.product_media pm
         JOIN catalog.products p ON p.id = pm.product_id
         JOIN catalog.product_submissions ps ON ps.product_id = p.id
         WHERE pm.id = $1 AND pm.product_id = $2 AND pm.in_gallery
           AND ps.seller_id = $3 AND ps.status = 'APPROVED' AND ps.revision_of_submission_id IS NULL
         FOR UPDATE OF p, pm`,
        [input.mediaId, input.productId, input.sellerId],
      );
      const row = found.rows[0];
      if (row === undefined) {
        await client.query('ROLLBACK');
        return null;
      }
      const imageUrl = mediaUrl(input.mediaId, row.content_type);
      await client.query('UPDATE catalog.product_media SET in_gallery = false WHERE id = $1', [
        input.mediaId,
      ]);
      const previousId = mediaIdOf(row.previous);
      if (previousId !== null) {
        await client.query(
          `UPDATE catalog.product_media SET in_gallery = true
           WHERE id = $1 AND product_id = $2 AND removed_at IS NULL`,
          [previousId, input.productId],
        );
      }
      await client.query('UPDATE catalog.products SET image_url = $2 WHERE id = $1', [
        input.productId,
        imageUrl,
      ]);
      await client.query(
        `INSERT INTO platform.audit_events
           (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
            correlation_id, before_data, after_data)
         VALUES ($7, $1, $2, 'product.cover_changed', 'SUCCEEDED', 'product', $3, $4, $5, $6)`,
        [
          input.userId,
          JSON.stringify({ type: 'SELLER', id: input.sellerId }),
          input.productId,
          input.correlationId,
          JSON.stringify({ imageUrl: row.previous }),
          JSON.stringify({ imageUrl }),
          input.actorType ?? 'seller_user',
        ],
      );
      await client.query('COMMIT');
      return imageUrl;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        broken = true;
      }
      throw error;
    } finally {
      client.release(broken);
    }
  }

  /** A stored photo's bytes, or null (unknown name or no such file). */
  public read(file: string): Promise<Buffer | null> {
    return MEDIA_FILE_PATTERN.test(file) ? this.store.read(file) : Promise.resolve(null);
  }

  /**
   * `<uuid>-1080.webp` (phones, instead of the 1600 px photo) or `<uuid>-320.webp` (thumbnails,
   * instead of the 640 px copy). Made from the photo on
   * first request and kept; deleting the photo deletes it too (mediaFilesFor). If the photo was
   * deleted while it was being made, the copy is removed again.
   */
  public async sizedPhoto(file: string): Promise<Buffer | null> {
    const suffix = onRequestSuffix(file);
    const side = suffix === null ? undefined : ON_REQUEST_SIZES[suffix];
    if (suffix === null || side === undefined || !MEDIA_FILE_PATTERN.test(file)) return null;
    const stored = await this.read(file);
    if (stored !== null) return stored;
    const id = file.slice(0, -`${suffix}.webp`.length);
    let source: Buffer | null = null;
    for (const ext of ['webp', 'png', 'jpg']) {
      source = await this.read(`${id}.${ext}`);
      if (source !== null) break;
    }
    const bytes = source === null ? null : await resizedImage(source, side);
    if (bytes === null) return null;
    try {
      await this.store.put(file, bytes);
      const still = await Promise.all(
        ['webp', 'png', 'jpg'].map((ext) => this.read(`${id}.${ext}`)),
      );
      if (still.every((found) => found === null)) {
        await this.store.remove(file);
        return null;
      }
    } catch {
      // Serving the copy matters more than keeping it.
    }
    return bytes;
  }

  /**
   * A photo on the seller's own new-product proposal awaiting review (a cover and the gallery at
   * most). Staff see it while reviewing; approval makes it the product's photo.
   */
  public async attachToSubmission(input: {
    submissionId: string;
    sellerId: string;
    userId: string;
    bytes: Buffer;
    smallBytes: Buffer;
    image: ImageType;
    correlationId: string;
  }): Promise<{ outcome: 'ATTACHED' | 'NOT_FOUND' | 'LIMIT_REACHED'; url?: string; id?: string }> {
    const id = randomUUID();
    const file = `${id}.${input.image.ext}`;
    const stored = [
      { file, bytes: input.bytes },
      { file: smallVariantOf(file) ?? file, bytes: input.smallBytes },
    ];
    const sha256 = createHash('sha256').update(input.bytes).digest('hex');
    for (const entry of stored) await this.store.stage(entry.file, entry.bytes);
    let committed = false;
    const client = await this.pool.connect();
    let broken = false;
    try {
      await client.query('BEGIN');
      // The proposal row lock serializes concurrent uploads to the same proposal.
      const own = await client.query(
        `SELECT id FROM catalog.product_submissions
         WHERE id = $1 AND seller_id = $2 AND status = 'PENDING_REVIEW'
           AND revision_of_submission_id IS NULL
         FOR UPDATE`,
        [input.submissionId, input.sellerId],
      );
      if (own.rowCount !== 1) {
        await client.query('ROLLBACK');
        return { outcome: 'NOT_FOUND' };
      }
      const count = await client.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM catalog.submission_photos WHERE submission_id = $1',
        [input.submissionId],
      );
      if ((count.rows[0]?.n ?? 0) >= MAX_PROPOSAL_PHOTOS) {
        await client.query('ROLLBACK');
        return { outcome: 'LIMIT_REACHED' };
      }
      await client.query(
        `INSERT INTO catalog.submission_photos
           (id, submission_id, seller_id, uploaded_by, content_type, byte_size, sha256)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          id,
          input.submissionId,
          input.sellerId,
          input.userId,
          input.image.contentType,
          input.bytes.length,
          sha256,
        ],
      );
      await client.query(
        `INSERT INTO platform.audit_events
           (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
            correlation_id, after_data)
         VALUES ('seller_user', $1, $2, 'product_submission.photo_added', 'SUCCEEDED',
           'product_submission', $3, $4, $5)`,
        [
          input.userId,
          JSON.stringify({ type: 'SELLER', id: input.sellerId }),
          input.submissionId,
          input.correlationId,
          JSON.stringify({ mediaId: id, sha256, bytes: input.bytes.length }),
        ],
      );
      for (const entry of stored) await this.store.publish(entry.file);
      await client.query('COMMIT');
      committed = true;
      return { outcome: 'ATTACHED', url: `/media/${file}`, id };
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        broken = true;
      }
      throw error;
    } finally {
      client.release(broken);
      if (!committed) for (const entry of stored) await this.store.remove(entry.file);
    }
  }

  /** Removes a photo from the seller's own proposal while it awaits review; deletes its files. */
  public async removeSubmissionPhoto(input: {
    submissionId: string;
    mediaId: string;
    sellerId: string;
    userId: string;
    correlationId: string;
  }): Promise<string | null> {
    const removed = await this.pool.query<{ content_type: string }>(
      `DELETE FROM catalog.submission_photos sp
       WHERE sp.id = $1 AND sp.submission_id = $2 AND sp.seller_id = $3
         AND EXISTS (SELECT 1 FROM catalog.product_submissions ps
           WHERE ps.id = sp.submission_id AND ps.status = 'PENDING_REVIEW')
       RETURNING sp.content_type`,
      [input.mediaId, input.submissionId, input.sellerId],
    );
    const row = removed.rows[0];
    if (row === undefined) return null;
    const url = mediaUrl(input.mediaId, row.content_type);
    await this.pool.query(
      `INSERT INTO platform.audit_events
         (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
          correlation_id, before_data)
       VALUES ('seller_user', $1, $2, 'product_submission.photo_removed', 'SUCCEEDED',
         'product_submission', $3, $4, $5)`,
      [
        input.userId,
        JSON.stringify({ type: 'SELLER', id: input.sellerId }),
        input.submissionId,
        input.correlationId,
        JSON.stringify({ mediaId: input.mediaId }),
      ],
    );
    await deleteMediaFiles(this.store, url).catch(() => undefined);
    return url;
  }

  /** The shop that proposed the product (its photos are stored under that shop). */
  public async productOwner(productId: string): Promise<string | null> {
    const result = await this.pool.query<{ seller_id: string }>(
      `SELECT seller_id FROM catalog.product_submissions
       WHERE product_id = $1 AND status = 'APPROVED' AND revision_of_submission_id IS NULL
       LIMIT 1`,
      [productId],
    );
    return result.rows[0]?.seller_id ?? null;
  }

  public async attach(input: {
    productId: string;
    sellerId: string;
    userId: string;
    bytes: Buffer;
    /** The 640 px variant stored next to the photo. */
    smallBytes: Buffer;
    image: ImageType;
    correlationId: string;
    /** Adds an extra photo instead of replacing the cover. */
    gallery?: boolean;
    actorType?: 'seller_user' | 'staff';
  }): Promise<{ outcome: AttachOutcome; imageUrl?: string; mediaId?: string }> {
    const gallery = input.gallery === true;
    const id = randomUUID();
    const file = `${id}.${input.image.ext}`;
    const stored = [
      { file, bytes: input.bytes },
      { file: smallVariantOf(file) ?? file, bytes: input.smallBytes },
    ];
    const sha256 = createHash('sha256').update(input.bytes).digest('hex');
    for (const entry of stored) await this.store.stage(entry.file, entry.bytes);
    let committed = false;
    const client = await this.pool.connect();
    let broken = false;
    try {
      await client.query('BEGIN');
      const owner = await client.query<{ seller_status: string; previous: string }>(
        `SELECT s.status AS seller_status, p.image_url AS previous
         FROM catalog.product_submissions ps
         JOIN sellers.sellers s ON s.id = ps.seller_id
         JOIN catalog.products p ON p.id = ps.product_id
         WHERE ps.product_id = $1 AND ps.seller_id = $2 AND ps.status = 'APPROVED'
           AND ps.revision_of_submission_id IS NULL
         FOR UPDATE OF p`,
        [input.productId, input.sellerId],
      );
      const row = owner.rows[0];
      if (row === undefined) {
        await client.query('ROLLBACK');
        return { outcome: 'NOT_FOUND' };
      }
      if (row.seller_status !== 'APPROVED') {
        await client.query('ROLLBACK');
        return { outcome: 'SELLER_NOT_APPROVED' };
      }
      if (gallery) {
        // The product row lock above serializes concurrent uploads for the same product.
        const count = await client.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM catalog.product_media WHERE product_id = $1 AND in_gallery',
          [input.productId],
        );
        if ((count.rows[0]?.n ?? 0) >= MAX_GALLERY_PHOTOS) {
          await client.query('ROLLBACK');
          return { outcome: 'LIMIT_REACHED' };
        }
      }
      await client.query(
        `INSERT INTO catalog.product_media
           (id, product_id, seller_id, uploaded_by, content_type, byte_size, sha256, in_gallery)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          id,
          input.productId,
          input.sellerId,
          input.userId,
          input.image.contentType,
          input.bytes.length,
          sha256,
          gallery,
        ],
      );
      const imageUrl = `/media/${file}`;
      if (!gallery) {
        await client.query('UPDATE catalog.products SET image_url = $2 WHERE id = $1', [
          input.productId,
          imageUrl,
        ]);
      }
      await client.query(
        `INSERT INTO platform.audit_events
           (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
            correlation_id, after_data)
         VALUES ($7, $1, $2, $6, 'SUCCEEDED', 'product', $3, $4, $5)`,
        [
          input.userId,
          JSON.stringify({ type: 'SELLER', id: input.sellerId }),
          input.productId,
          input.correlationId,
          JSON.stringify({ mediaId: id, sha256, bytes: input.bytes.length }),
          gallery ? 'product.gallery_photo_added' : 'product.photo_uploaded',
          input.actorType ?? 'seller_user',
        ],
      );
      // Publish the files before committing so a committed URL always resolves.
      for (const entry of stored) await this.store.publish(entry.file);
      await client.query('COMMIT');
      committed = true;
      // The replaced cover is deleted for good (a failure only leaves an unreferenced file).
      if (!gallery) await deleteMediaFiles(this.store, row.previous).catch(() => undefined);
      return { outcome: 'ATTACHED', imageUrl, mediaId: id };
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        broken = true;
      }
      throw error;
    } finally {
      client.release(broken);
      if (!committed) {
        for (const entry of stored) await this.store.remove(entry.file);
      }
    }
  }
}
