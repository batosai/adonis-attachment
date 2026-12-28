/**
 * @jrmc/adonis-attachment
 *
 * @license MIT
 * @copyright Jeremy Chaufourier <jeremy@chaufourier.fr>
 */

import type { Readable } from 'node:stream'

import { BaseModel, column } from '@adonisjs/lucid/orm'
import type { DateTime } from 'luxon'

import type { Attachment } from '../../../core/attachment.js'
import type { AttachmentMetadata } from '../../../media/media_metadata.js'
import { resolveAttachmentService } from '../resolve_attachment_service.js'
import { attachmentDateTime } from './attachment_date_time.js'
import { consumeAttachmentUuid } from './attachment_uuid.js'

/**
 * Default Lucid model for a stored attachment blob.
 * Applications may extend this model to add their own scopes and serialization rules.
 */
export class AttachmentModel extends BaseModel {
  static table = 'adonis_attachments'
  static selfAssignPrimaryKey = true

  @column({ isPrimary: true, consume: consumeAttachmentUuid })
  declare id: string

  @column({ consume: consumeAttachmentUuid })
  declare parentId: string | null

  @column()
  declare variantKey: string | null

  @column()
  declare disk: string

  @column()
  declare path: string

  @column()
  declare name: string

  @column()
  declare originalName: string

  @column()
  declare mimeType: string

  @column()
  declare extname: string

  @column({
    consume(value: string | number) {
      // PostgreSQL returns BIGINT as a string; keep Attachment.size numeric.
      const size = Number(value)
      if (!Number.isSafeInteger(size) || size < 0) {
        throw new RangeError('Attachment size must be a non-negative safe integer')
      }
      return size
    },
  })
  declare size: number

  @column()
  declare blurhash: string | null

  /** Runtime-only URL populated by relation accessors when enabled. */
  declare url: string | undefined

  @column({
    prepare(value: AttachmentMetadata | null) {
      return value === null ? null : JSON.stringify(value)
    },
    consume(value: unknown) {
      if (value === null || value === undefined || typeof value !== 'string') {
        return value as AttachmentMetadata | null
      }

      return JSON.parse(value) as AttachmentMetadata
    },
  })
  declare metadata: AttachmentMetadata | null

  @attachmentDateTime({ autoCreate: true })
  declare createdAt: DateTime

  @attachmentDateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  /** Loads the whole file into memory. Prefer `getStream()` for large files. */
  async getBytes(): Promise<Uint8Array> {
    const service = await resolveAttachmentService()
    return service.read(this.toAttachment())
  }

  /** Loads the whole file into memory. Prefer `getStream()` for large files. */
  async getBuffer(): Promise<Buffer> {
    const bytes = await this.getBytes()
    // Wrap the same memory: Buffer.from(bytes) would copy the entire file.
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }

  /** Opens a stream on the file. Storage errors may also be emitted by the stream itself. */
  async getStream(): Promise<Readable> {
    const service = await resolveAttachmentService()
    return service.readStream(this.toAttachment())
  }

  toAttachment(): Attachment {
    return {
      id: this.id,
      disk: this.disk,
      path: this.path,
      name: this.name,
      originalName: this.originalName,
      mimeType: this.mimeType,
      extname: this.extname,
      size: this.size,
      ...(this.blurhash ? { blurhash: this.blurhash } : {}),
      ...(this.metadata ? { metadata: this.metadata } : {}),
      ...(this.url ? { url: this.url } : {}),
    }
  }
}
