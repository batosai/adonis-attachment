/**
 * @jrmc/adonis-attachment
 *
 * @license MIT
 * @copyright Jeremy Chaufourier <jeremy@chaufourier.fr>
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { test } from '@japa/runner'

import { AdonisDriveStorage, AttachmentManager, AttachmentService } from '../index.js'

test.group('AdonisDriveStorage', () => {
  test('writes an attachment through the selected Drive disk', async ({ assert }) => {
    const calls: Array<{ disk: string | undefined; path: string; contents: Uint8Array }> = []
    const storage = new AdonisDriveStorage({
      use(disk) {
        return {
          async put(path, contents) {
            calls.push({ disk, path, contents })
          },
          async getBytes() {
            return new Uint8Array()
          },
          async delete() {},
        }
      },
    })

    await storage.write({
      disk: 's3',
      path: 'users/42/avatar.jpg',
      body: new Uint8Array([1, 2, 3]),
      mimeType: 'image/jpeg',
    })

    assert.deepEqual(calls, [
      { disk: 's3', path: 'users/42/avatar.jpg', contents: new Uint8Array([1, 2, 3]) },
    ])
  })

  test('passes the byte length of uploaded files to Drive and writes empty files as bytes', async ({ assert }) => {
    const calls: Array<{ method: 'put' | 'putStream'; body: string; contentLength?: number }> = []
    const storage = new AdonisDriveStorage({
      use: () => ({
        async put(_path, body) {
          calls.push({ method: 'put', body: Buffer.from(body).toString() })
        },
        async putStream(_path, stream, options?: { contentLength: number }) {
          calls.push({ method: 'putStream', body: (await buffer(stream)).toString(), ...options })
        },
        async getBytes() { return new Uint8Array() },
        async delete() {},
      }),
    })
    const manager = new AttachmentManager(new AttachmentService({
      storage, defaultDisk: 's3', queue: { async enqueue() {} },
    }))
    const directory = await mkdtemp(join(tmpdir(), 'attachment-drive-'))
    try {
      const tmpPath = join(directory, 'upload.txt')
      for (const body of ['été', '']) {
        await writeFile(tmpPath, body)
        const draft = await manager.createFromFile({ tmpPath, clientName: 'upload.txt' })
        await draft.persist()
      }
      assert.deepEqual(calls, [
        { method: 'putStream', body: 'été', contentLength: 5 },
        { method: 'put', body: '' },
      ])
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  test('falls back to bytes for disks without streaming methods', async ({ assert }) => {
    let bytes: Uint8Array = Buffer.alloc(0)
    const storage = new AdonisDriveStorage({
      use: () => ({
        async put(_path, body) { bytes = body },
        async getBytes() { return bytes },
        async delete() {},
      }),
    })
    const location = { disk: 'fs', path: 'file.txt' }
    await storage.writeStream({ ...location, mimeType: 'text/plain', stream: Readable.from(['data']) })
    assert.equal((await buffer(await storage.readStream(location))).toString(), 'data')
  })

  test('deletes an attachment through the selected Drive disk', async ({ assert }) => {
    const calls: Array<{ disk: string | undefined; path: string }> = []
    const storage = new AdonisDriveStorage({
      use(disk) {
        return {
          async put() {},
          async getBytes() {
            return new Uint8Array()
          },
          async delete(path) {
            calls.push({ disk, path })
          },
        }
      },
    })

    await storage.remove({ disk: 'public', path: 'users/42/avatar.jpg' })

    assert.deepEqual(calls, [{ disk: 'public', path: 'users/42/avatar.jpg' }])
  })

  test('reads an attachment through the selected Drive disk', async ({ assert }) => {
    const storage = new AdonisDriveStorage({
      use() {
        return {
          async put() {},
          async getBytes(path) {
            assert.equal(path, 'users/42/avatar.jpg')
            return new Uint8Array([1, 2, 3])
          },
          async delete() {},
        }
      },
    })

    assert.deepEqual(
      await storage.read({ disk: 'public', path: 'users/42/avatar.jpg' }),
      new Uint8Array([1, 2, 3])
    )
  })

  test('resolves public and signed URLs when the selected disk supports them', async ({ assert }) => {
    const calls: Array<{ type: string; path: string; options?: Record<string, unknown> }> = []
    const storage = new AdonisDriveStorage({
      use() {
        return {
          async put() {},
          async getBytes() { return new Uint8Array() },
          async delete() {},
          async getUrl(path) {
            calls.push({ type: 'public', path })
            return `https://cdn.example.test/${path}`
          },
          async getSignedUrl(path, options) {
            calls.push({ type: 'signed', path, ...(options ? { options } : {}) })
            return `https://cdn.example.test/${path}?signature=value`
          },
        }
      },
    })

    assert.equal(await storage.getUrl({ disk: 's3', path: 'users/42/avatar.jpg' }), 'https://cdn.example.test/users/42/avatar.jpg')
    assert.equal(
      await storage.getSignedUrl({ disk: 's3', path: 'users/42/avatar.jpg' }, { expiresIn: '15m' }),
      'https://cdn.example.test/users/42/avatar.jpg?signature=value'
    )
    assert.deepEqual(calls, [
      { type: 'public', path: 'users/42/avatar.jpg' },
      { type: 'signed', path: 'users/42/avatar.jpg', options: { expiresIn: '15m' } },
    ])
  })
})
