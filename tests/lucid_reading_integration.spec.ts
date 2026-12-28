/**
 * @jrmc/adonis-attachment
 *
 * @license MIT
 * @copyright Jeremy Chaufourier <jeremy@chaufourier.fr>
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buffer } from 'node:stream/consumers'
import { setApp } from '@adonisjs/core/services/app'
import type { Database } from '@adonisjs/lucid/database'
import { BaseModel, column } from '@adonisjs/lucid/orm'
import { test } from '@japa/runner'

import { AttachmentService } from '../src/core/attachment_service.js'
import { LocalFileStorage } from '../src/storages/local_file_storage.js'
import {
  attachment,
  attachments,
  LucidAttachmentStore,
  type AttachmentCollectionRelation,
  type AttachmentRelation,
} from '../src/stores/lucid/index.js'
import type { AttachmentModel } from '../src/stores/lucid/models/attachment_model.js'
import { createLucidTestDatabase } from './helpers/lucid_test_database.js'

class ReadingUser extends BaseModel {
  static table = 'reading_users'
  static selfAssignPrimaryKey = true

  @column({ isPrimary: true })
  declare id: string

  @attachment({ folder: 'avatars' })
  declare avatar: AttachmentRelation

  @attachments({ folder: 'gallery' })
  declare gallery: AttachmentCollectionRelation
}

/** Reads one file through the three methods. */
async function readAll(model: AttachmentModel) {
  return [
    new TextDecoder().decode(await model.getBytes()),
    (await model.getBuffer()).toString(),
    (await buffer(await model.getStream())).toString(),
  ]
}

test.group('Reading files through Lucid relations with SQLite', (group) => {
  let root: string
  let database: Database
  let service: AttachmentService
  const draft = (contents: string) =>
    service.createDraft({ body: Buffer.from(contents), originalName: 'file.txt', mimeType: 'text/plain' })

  group.each.setup(async () => {
    root = await mkdtemp(join(tmpdir(), 'attachment-reading-'))
    database = await createLucidTestDatabase()
    ReadingUser.useAdapter(database.modelAdapter())
    await database.connection().schema.createTable('reading_users', (table) => {
      table.string('id').primary()
    })
    service = new AttachmentService({
      storage: new LocalFileStorage({ location: root }),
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

    return async () => {
      await database.manager.closeAll()
      await rm(root, { recursive: true, force: true })
    }
  })

  test('reads a saved attachment after reloading its owner', async ({ assert }) => {
    const user = new ReadingUser()
    user.id = 'user-1'
    user.avatar.set(draft('été'))
    await user.save()

    const reloaded = await ReadingUser.findOrFail('user-1')
    const link = await reloaded.avatar.get()

    assert.deepEqual(await readAll(link!.attachment), ['été', 'été', 'été'])
  })

  test('reads the new file after a replacement', async ({ assert }) => {
    const user = new ReadingUser()
    user.id = 'user-1'
    user.avatar.set(draft('before'))
    await user.save()
    const previous = (await user.avatar.get())!.attachment
    user.avatar.set(draft('after'))
    await user.save()

    const reloaded = await ReadingUser.findOrFail('user-1')
    const link = await reloaded.avatar.get()

    assert.deepEqual(await readAll(link!.attachment), ['after', 'after', 'after'])
    await assert.rejects(() => previous.getBytes(), /ENOENT/)
  })

  test('reads persisted variants and collection items', async ({ assert }) => {
    const user = new ReadingUser()
    user.id = 'user-1'
    user.avatar.set(draft('original'))
    user.gallery.add(draft('first'))
    user.gallery.add(draft('second'))
    await user.save()
    const original = (await user.avatar.get())!.attachment
    await new LucidAttachmentStore().createVariant(original, 'thumbnail', await draft('thumbnail').persist())

    const reloaded = await ReadingUser.findOrFail('user-1')
    const [thumbnail] = await reloaded.avatar.variants()
    const items = await reloaded.gallery.all()

    assert.deepEqual(await readAll(thumbnail!), ['thumbnail', 'thumbnail', 'thumbnail'])
    assert.deepEqual(
      await Promise.all(items.map(async (item) => (await item.attachment.getBuffer()).toString())),
      ['first', 'second']
    )
  })
})
