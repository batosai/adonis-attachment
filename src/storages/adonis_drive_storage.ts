/**
 * @jrmc/adonis-attachment
 *
 * @license MIT
 * @copyright Jeremy Chaufourier <jeremy@chaufourier.fr>
 */

import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { configProvider } from '@adonisjs/core'
import type { ApplicationService } from '@adonisjs/core/types'

import type {
  AttachmentSignedUrlOptions,
  AttachmentStorage,
  AttachmentStorageContext,
  StorageLocation,
  WriteAttachmentInput,
  WriteAttachmentStreamInput,
} from '../core/storage.js'
import { AttachmentError } from '../errors.js'
import { loadOptionalDependency } from '../utils/optional_dependency.js'

export type AdonisDriveDisk = {
  put(path: string, contents: Uint8Array): Promise<void>
  getBytes(path: string): Promise<Uint8Array>
  getStream?(path: string): Promise<Readable>
  putStream?(path: string, contents: Readable, options?: { contentLength: number }): Promise<void>
  delete(path: string): Promise<void>
  getUrl?(path: string): Promise<string>
  getSignedUrl?(path: string, options?: AttachmentSignedUrlOptions): Promise<string>
}

/**
 * Structural subset of Adonis DriveService. Keeping it local makes this adapter
 * optional while still accepting the real Drive service through TypeScript's structural typing.
 */
export type AdonisDriveService = {
  use(disk?: string): AdonisDriveDisk
}

export type AdonisDriveStorageOptions = {
  /** Override the default Drive disk for attachments. */
  disk?: string
}

export class AdonisDriveStorage implements AttachmentStorage {
  readonly #drive: AdonisDriveService
  readonly defaultDisk: string | undefined

  constructor(drive: AdonisDriveService, defaultDisk?: string) {
    this.#drive = drive
    this.defaultDisk = defaultDisk
  }

  /**
   * Creates a Drive adapter using the default disk declared in config/drive.ts.
   */
  static async fromApp(app: ApplicationService, context: AttachmentStorageContext = {}): Promise<AdonisDriveStorage> {
    return AdonisDriveStorage.configure()(app, context)
  }

  static configure(options: AdonisDriveStorageOptions = {}) {
    return async (app: ApplicationService, _context: AttachmentStorageContext): Promise<AdonisDriveStorage> => {
      await loadOptionalDependency('@adonisjs/drive')

      const config = await configProvider.resolve<{ config: { default: string } }>(
        app,
        app.config.get('drive')
      )

      if (!config) {
        throw new AttachmentError('Drive config is required when using AdonisDriveStorage.fromApp', {
          code: 'E_DRIVE_CONFIG_NOT_FOUND',
        })
      }

      return new AdonisDriveStorage(
        (await app.container.make('drive.manager')) as AdonisDriveService,
        options.disk ?? config.config.default
      )
    }
  }

  async write(input: WriteAttachmentInput): Promise<void> {
    await this.#drive.use(input.disk).put(input.path, input.body)
  }

  read(location: StorageLocation): Promise<Uint8Array> {
    return this.#drive.use(location.disk).getBytes(location.path)
  }

  async readStream(location: StorageLocation): Promise<Readable> {
    const disk = this.#drive.use(location.disk)
    return disk.getStream ? disk.getStream(location.path) : Readable.from([await disk.getBytes(location.path)])
  }

  async writeStream({ disk: diskName, path, stream, contentLength }: WriteAttachmentStreamInput): Promise<void> {
    const disk = this.#drive.use(diskName)
    // FlyDrive's S3 driver drops a zero content length from its stream options.
    if (!disk.putStream || contentLength === 0) {
      await disk.put(path, await buffer(stream))
      return
    }

    await disk.putStream(path, stream, contentLength === undefined ? undefined : { contentLength })
  }

  async remove(location: StorageLocation): Promise<void> {
    await this.#drive.use(location.disk).delete(location.path)
  }

  getUrl(location: StorageLocation): Promise<string | undefined> {
    return this.#drive.use(location.disk).getUrl?.(location.path) ?? Promise.resolve(undefined)
  }

  getSignedUrl(
    location: StorageLocation,
    options?: AttachmentSignedUrlOptions
  ): Promise<string | undefined> {
    return this.#drive.use(location.disk).getSignedUrl?.(location.path, options) ?? Promise.resolve(undefined)
  }
}
