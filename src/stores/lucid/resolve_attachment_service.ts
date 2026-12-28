/**
 * @jrmc/adonis-attachment
 *
 * @license MIT
 * @copyright Jeremy Chaufourier <jeremy@chaufourier.fr>
 */

import app from '@adonisjs/core/services/app'

import type { AttachmentService } from '../../core/attachment_service.js'

/** Resolves the configured service from the container of the running application. */
export async function resolveAttachmentService(): Promise<AttachmentService> {
  return (await app.container.make('jrmc.attachment')) as AttachmentService
}
