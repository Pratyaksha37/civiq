import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { z } from 'zod';
import { uploadIntentSchema } from '@civiq/shared';
import { createToken, hashToken, equalToken } from '../auth/crypto.js';
import { AppError } from '../../lib/errors.js';
import { CivicService, missing, type Actor } from './service.js';

export class MediaService {
  constructor(readonly civic: CivicService) {}
  async intent(input: z.infer<typeof uploadIntentSchema>, actor: Actor) {
    let issueId: string | null = null;
    if (input.kind === 'AFTER') {
      if (!actor.user || actor.user.role !== 'AUTHORITY')
        throw new AppError(
          403,
          'FORBIDDEN',
          'Only assigned authority staff can upload repair evidence.',
        );
      const issue = await this.civic.staffIssue(
        input.issuePublicId!,
        actor.user,
      );
      if (!['IN_PROGRESS', 'INSPECTED', 'REOPENED'].includes(issue.status))
        throw new AppError(
          409,
          'INVALID_STATUS_TRANSITION',
          'Repair evidence cannot be added at this stage.',
        );
      issueId = issue.id;
    } else if (actor.user && actor.user.role !== 'CITIZEN')
      throw new AppError(
        403,
        'FORBIDDEN',
        'Use a citizen account for reporting.',
      );
    const count = await this.civic.models.Media.countDocuments({
      ...this.civic.ownerFilter(actor),
      kind: input.kind,
      issueId,
      status: { $in: ['PENDING', 'READY', 'PROCESSING'] },
      createdAt: { $gt: new Date(Date.now() - 3600_000) },
    });
    if (count >= 20)
      throw new AppError(
        429,
        'UPLOAD_LIMIT',
        'Too many uploads in this session. Please try again later.',
      );
    const ticket = createToken();
    const expiresAt = new Date(Date.now() + 600_000);
    const media = await this.civic.models.Media.create({
      ...input,
      ...this.civic.ownerFilter(actor),
      issueId,
      rawKey: `pending/${randomUUID()}`,
      uploadTokenHash: hashToken(ticket),
      expiresAt,
    });
    const uploadUrl =
      this.civic.storage.mode === 's3'
        ? await this.civic.storage.uploadUrl(
            media.rawKey,
            input.mimeType,
            input.sizeBytes,
          )
        : `/api/v1/media/${media.id}/upload`;
    return {
      mediaId: media.id,
      uploadUrl,
      ...(this.civic.storage.mode === 'local' ? { uploadToken: ticket } : {}),
      expiresAt: expiresAt.toISOString(),
      storage: this.civic.storage.mode,
    };
  }
  async upload(id: string, ticket: string, body: Buffer) {
    if (this.civic.storage.mode !== 'local') throw missing();
    const media = await this.civic.models.Media.findOne({
      _id: id,
      status: 'PENDING',
      expiresAt: { $gt: new Date() },
    });
    if (!media || !equalToken(hashToken(ticket), media.uploadTokenHash))
      throw missing();
    if (body.length !== media.sizeBytes)
      throw new AppError(
        400,
        'INVALID_MEDIA',
        'The uploaded size differs from the upload intent.',
      );
    await this.civic.storage.put(media.rawKey, body, media.mimeType);
  }
  async complete(id: string, actor: Actor) {
    const media = await this.civic.models.Media.findOne({
      _id: id,
      ...this.civic.ownerFilter(actor),
    });
    if (!media) throw missing();
    if (media.status === 'READY') return { mediaId: media.id, status: 'READY' };
    if (media.status !== 'PENDING' || media.expiresAt.getTime() <= Date.now())
      throw new AppError(
        409,
        'INVALID_MEDIA',
        'Upload expired or is already being processed.',
      );
    if (media.kind === 'AFTER') {
      const issue = await this.civic.models.Issue.findById(media.issueId);
      if (!actor.user || !issue) throw missing();
      await this.civic.staffIssue(issue.publicId, actor.user);
    }
    const locked = await this.civic.models.Media.updateOne(
      { _id: media._id, status: 'PENDING' },
      { $set: { status: 'PROCESSING' } },
    );
    if (locked.modifiedCount !== 1)
      throw new AppError(
        409,
        'INVALID_MEDIA',
        'Image processing is already in progress.',
      );
    let raw: Buffer;
    try {
      raw = await this.civic.storage.get(media.rawKey);
    } catch (error) {
      await this.civic.models.Media.updateOne(
        { _id: media._id },
        { $set: { status: 'PENDING' } },
      );
      const absent =
        error instanceof Error &&
        (error.name === 'NoSuchKey' ||
          error.name === 'NotFound' ||
          ('code' in error && error.code === 'ENOENT'));
      if (!absent)
        throw new AppError(
          503,
          'STORAGE_UNAVAILABLE',
          'Image storage is temporarily unavailable. Retry completing the upload.',
        );
      throw new AppError(
        400,
        'UPLOAD_MISSING',
        'Upload the image before completing it.',
      );
    }
    let clean: Buffer;
    try {
      if (raw.length !== media.sizeBytes || raw.length > 10 * 1024 * 1024)
        throw new Error('Invalid size');
      const metadata = await sharp(raw, {
        limitInputPixels: 40_000_000,
        animated: false,
      }).metadata();
      const expected = {
        'image/jpeg': 'jpeg',
        'image/png': 'png',
        'image/webp': 'webp',
      }[media.mimeType];
      if (
        !expected ||
        metadata.format !== expected ||
        (metadata.pages ?? 1) > 1 ||
        !metadata.width ||
        !metadata.height
      )
        throw new Error('Invalid image');
      clean = await sharp(raw, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize({
          width: 2400,
          height: 2400,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 85 })
        .toBuffer();
    } catch {
      await this.civic.models.Media.updateOne(
        { _id: media._id },
        { $set: { status: 'REJECTED' } },
      );
      await this.civic.storage.delete(media.rawKey).catch(() => undefined);
      throw new AppError(
        400,
        'INVALID_MEDIA',
        'Use a valid, non-animated JPEG, PNG or WebP image under 10 MB and 40 megapixels.',
      );
    }
    const readyKey = `ready/${randomUUID()}.jpg`;
    try {
      await this.civic.storage.put(readyKey, clean, 'image/jpeg');
      await this.civic.models.Media.updateOne(
        { _id: media._id, status: 'PROCESSING' },
        {
          $set: {
            readyKey,
            status: 'READY',
            ...(media.issueId ? { attachedAt: new Date() } : {}),
          },
        },
      );
    } catch {
      await this.civic.models.Media.updateOne(
        { _id: media._id, status: 'PROCESSING' },
        { $set: { status: 'PENDING' } },
      );
      throw new AppError(
        503,
        'STORAGE_UNAVAILABLE',
        'Image storage is temporarily unavailable. Retry completing the upload.',
      );
    }
    await this.civic.storage.delete(media.rawKey).catch(() => undefined);
    return { mediaId: media.id, status: 'READY' };
  }

  async content(id: string, actor: Actor, token?: string) {
    const media = await this.civic.models.Media.findOne({
      _id: id,
      status: 'READY',
      issueId: { $ne: null },
    });
    if (!media?.readyKey) throw missing();
    const issue = await this.civic.models.Issue.findById(media.issueId);
    if (!issue) throw missing();
    if (
      issue.visibility !== 'PUBLIC' &&
      actor.user?.role !== 'ADMIN' &&
      !this.civic.isReporter(issue, actor, token)
    ) {
      if (!actor.user || actor.user.role !== 'AUTHORITY') throw missing();
      await this.civic.staffIssue(issue.publicId, actor.user);
    }
    return this.civic.storage.get(media.readyKey);
  }
}
