/**
 * @jrmc/adonis-attachment
 *
 * @license MIT
 * @copyright Jeremy Chaufourier <jeremy@chaufourier.fr>
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { setApp } from '@adonisjs/core/services/app'
import { test } from '@japa/runner'

import { AttachmentService } from '../src/core/attachment_service.js'
import type { AttachmentStorage, StorageLocation } from '../src/core/storage.js'
import { AdonisDriveStorage } from '../src/storages/adonis_drive_storage.js'
import { LocalFileStorage } from '../src/storages/local_file_storage.js'
import { AttachmentModel } from '../src/stores/lucid/models/attachment_model.js'

function useStorage(storage: AttachmentStorage) {
  const service = new AttachmentService({
    storage,
    defaultDisk: 'fs',
    queue: { async enqueue() {} },
  })
  setApp({
    container: {
      async make(binding: string) {
        if (binding !== 'jrmc.attachment') throw new Error(`Unexpected binding: ${binding}`)
        return service
      },
    },
  } as never)
}

function memoryStorage(overrides: Partial<AttachmentStorage>): AttachmentStorage {
  return {
    async write() {},
    async read() {
      return new Uint8Array()
    },
    async remove() {},
    ...overrides,
  }
}

function createModel(disk = 'fs', path = 'docs/report.txt') {
  const model = new AttachmentModel()
  model.id = 'attachment-id'
  model.disk = disk
  model.path = path
  model.name = 'report.txt'
  model.originalName = 'report.txt'
  model.mimeType = 'text/plain'
  model.extname = 'txt'
  model.size = 4
  return model
}

test.group('AttachmentModel reading', () => {
  test('reads bytes, a buffer and a stream from local storage', async ({ assert }) => {
    const root = await mkdtemp(join(tmpdir(), 'attachment-model-'))
    try {
      await mkdir(join(root, 'docs'))
      await writeFile(join(root, 'docs/report.txt'), 'été')
      useStorage(new LocalFileStorage({ location: root }))
      const model = createModel()

      assert.equal(new TextDecoder().decode(await model.getBytes()), 'été')
      const contents = await model.getBuffer()
      assert.isTrue(Buffer.isBuffer(contents))
      assert.equal(contents.toString(), 'été')
      const stream = await model.getStream()
      assert.instanceOf(stream, Readable)
      assert.equal((await buffer(stream)).toString(), 'été')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test('reads each attachment from its own Drive disk', async ({ assert }) => {
    const useDisk = (disk: string | undefined) => ({
      async put() {},
      async delete() {},
      async getBytes(path: string) {
        return new TextEncoder().encode(`${disk}:${path}`)
      },
      // Only one disk supports native streams; the other falls back to bytes.
      ...(disk === 's3'
        ? { async getStream(path: string) { return Readable.from([Buffer.from(`stream:${disk}:${path}`)]) } }
        : {}),
    })
    useStorage(new AdonisDriveStorage({ use: useDisk }))

    const remote = createModel('s3', 'remote.txt')
    const local = createModel('private', 'local.txt')

    assert.equal((await remote.getBuffer()).toString(), 's3:remote.txt')
    assert.equal((await local.getBuffer()).toString(), 'private:local.txt')
    assert.equal((await buffer(await remote.getStream())).toString(), 'stream:s3:remote.txt')
    assert.equal((await buffer(await local.getStream())).toString(), 'private:local.txt')
  })

  test('streams without loading the whole file through read()', async ({ assert }) => {
    const locations: StorageLocation[] = []
    useStorage(memoryStorage({
      async read() {
        throw new Error('read() must not be called')
      },
      async readStream(location) {
        locations.push(location)
        return Readable.from([Buffer.from('file')])
      },
    }))

    assert.equal((await buffer(await createModel('s3').getStream())).toString(), 'file')
    assert.deepEqual(locations, [{ disk: 's3', path: 'docs/report.txt' }])
  })

  test('returns a buffer limited to the bytes view, without copying it', async ({ assert }) => {
    const memory = new TextEncoder().encode('--file--')
    const view = memory.subarray(2, 6)
    useStorage(memoryStorage({ async read() { return view } }))

    const contents = await createModel().getBuffer()
    assert.equal(contents.toString(), 'file')
    assert.strictEqual(contents.buffer, memory.buffer)
  })

  test('propagates storage errors', async ({ assert }) => {
    const failure = new Error('disk unavailable')
    useStorage(memoryStorage({
      async read() { throw failure },
      async readStream() { throw failure },
    }))
    const model = createModel()

    for (const read of [() => model.getBytes(), () => model.getBuffer(), () => model.getStream()]) {
      const error = await read().then(() => undefined, (reason: unknown) => reason)
      assert.strictEqual(error, failure)
    }
  })

  test('reports a missing local file by rejection or through the stream', async ({ assert }) => {
    const root = await mkdtemp(join(tmpdir(), 'attachment-model-'))
    try {
      useStorage(new LocalFileStorage({ location: root }))
      const model = createModel()
      await assert.rejects(() => model.getBytes(), /ENOENT/)
      const stream = await model.getStream()
      await assert.rejects(() => buffer(stream), /ENOENT/)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
