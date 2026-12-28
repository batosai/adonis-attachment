/**
 * @jrmc/adonis-attachment
 *
 * @license MIT
 * @copyright Jeremy Chaufourier <jeremy@chaufourier.fr>
 */

import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { test } from '@japa/runner'

import { AttachmentService } from '../src/core/attachment_service.js'
import type { StorageLocation } from '../src/core/storage.js'
import { Attachment } from '../src/stores/lucid/legacy/attachment.js'

const file = {
  id: 'attachment-id',
  disk: 's3',
  path: 'docs/report.txt',
  name: 'report.txt',
  originalName: 'report.txt',
  mimeType: 'text/plain',
  extname: 'txt',
  size: 4,
}

function createService(
  readStream: (location: StorageLocation) => Promise<Readable>,
  read: () => Promise<Uint8Array> = async () => {
    throw new Error('read() must not be called')
  }
) {
  return new AttachmentService({
    defaultDisk: 'fs',
    queue: { async enqueue() {} },
    storage: {
      async write() {},
      read,
      readStream,
      async remove() {},
    },
  })
}

test.group('Legacy attachment reading', () => {
  test('returns a buffer limited to the bytes view, without copying it', async ({ assert }) => {
    const memory = new TextEncoder().encode('--file--')
    const service = createService(async () => Readable.from([]), async () => memory.subarray(2, 6))

    const contents = await new Attachment(file, service).getBuffer()
    assert.equal(contents.toString(), 'file')
    assert.strictEqual(contents.buffer, memory.buffer)
  })

  test('streams an original and its variants from their own location', async ({ assert }) => {
    const service = createService(async ({ disk, path }) => Readable.from([Buffer.from(`${disk}:${path}`)]))
    const variant = new Attachment({ ...file, disk: 'fs', path: 'thumbnail.txt' }, service, [], 'thumbnail')
    const attachment = new Attachment(file, service, [variant])

    assert.equal((await buffer(await attachment.getStream())).toString(), 's3:docs/report.txt')
    const stream = await attachment.getVariant('thumbnail')!.getStream()
    assert.equal((await buffer(stream)).toString(), 'fs:thumbnail.txt')
  })

  test('propagates storage errors', async ({ assert }) => {
    const service = createService(async () => {
      throw new Error('disk unavailable')
    })
    await assert.rejects(() => new Attachment(file, service).getStream(), 'disk unavailable')
  })

  test('rejects when the attachment has not been saved', async ({ assert }) => {
    const service = createService(async () => Readable.from([]))
    const draft = service.createDraft({ body: Buffer.from('file'), originalName: 'report.txt' })
    await assert.rejects(() => new Attachment(draft, service).getStream(), /Save the legacy attachment/)
  })
})
