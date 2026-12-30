/**
 * @jrmc/adonis-attachment
 *
 * @license MIT
 * @copyright Jeremy Chaufourier <jeremy@chaufourier.fr>
 */

import { access, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { test } from '@japa/runner'
import sharp from 'sharp'

import { defineConfig } from '../index.js'
import {
  CommandExecutionError,
  type CommandExecution,
  type CommandRunner,
} from '../src/media/binaries.js'
import {
  HeicDecoderUnavailableError,
  isHeicDecoderAvailable,
  withReadableImage,
  type HeicDecoderOptions,
} from '../src/media/heic.js'
import type { Attachment } from '../src/core/attachment.js'

// Synthetic, built like an iPhone photo: HEVC tiles, rotated a quarter turn, EXIF orientation 6.
// Once upright, the top half is red and the bottom half blue. Tests run from build/tests.
const path = fileURLToPath(new URL('../../tests/fixtures/iphone.heic', import.meta.url))
const heic: Attachment = {
  id: 'photo', disk: 'fs', path: 'photo.heic', name: 'photo.heic', originalName: 'photo.heic',
  mimeType: 'image/heic', extname: 'heic', size: 2472,
}
const available = await isHeicDecoderAvailable()

/** Stands for heif-dec: `decoders` lists its HEVC decoders, `write` names the file it produces. */
class FakeRunner implements CommandRunner {
  executions: CommandExecution[] = []

  constructor(
    private options: { decoders?: string; fail?: boolean; write?: (output: string) => string } = {}
  ) {}

  async run(execution: CommandExecution) {
    this.executions.push(execution)
    if (execution.args[0] === '--list-decoders') {
      const list = `AVIF decoders:\n- dav1d = dav1d\nHEIC decoders:\n${this.options.decoders ?? ''}JPEG decoders:\n`
      return { stdout: Buffer.from(list), stderr: new Uint8Array() }
    }
    if (this.options.fail) throw new CommandExecutionError(execution, 1, 'Could not decode')
    const output = execution.args.at(-1)!
    const image = sharp({ create: { width: 30, height: 40, channels: 3, background: 'red' } })
    await writeFile(this.options.write?.(output) ?? output, await image.jpeg().toBuffer())
    return { stdout: new Uint8Array(), stderr: new Uint8Array() }
  }
}

test.group('HEIC images', () => {
  test('decodes a file or bytes, then removes the temporary image', async ({ assert }) => {
    for (const source of [path, await readFile(path)]) {
      const runner = new FakeRunner()
      let decoded = ''
      const width = await withReadableImage(source, 'image/heic', async (image) => {
        decoded = image as string
        return (await sharp(image).metadata()).width
      }, { runner })
      assert.equal(width, 30)
      assert.equal(runner.executions[0]?.command, 'heif-dec')
      assert.equal(runner.executions[0]?.timeout, 60_000)
      await assert.rejects(() => access(decoded))
    }
  })

  test('keeps the first image of a file holding several', async ({ assert }) => {
    const runner = new FakeRunner({ write: (output) => output.replace('.jpg', '-1.jpg') })
    const width = await withReadableImage(path, 'image/heic',
      async (image) => (await sharp(image).metadata()).width, { runner })
    assert.equal(width, 30)
  })

  test('leaves images that Sharp reads alone', async ({ assert }) => {
    const runner = new FakeRunner()
    const pixel = sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } })
    const same = async (body: Buffer, mimeType: string) =>
      assert.strictEqual(await withReadableImage(body, mimeType, async (image) => image, { runner }), body)
    await same(await pixel.clone().png().toBuffer(), 'image/png')
    await same(await pixel.clone().avif().toBuffer(), 'image/heif')
    assert.lengthOf(runner.executions, 0)
  })

  test('tells a server without decoder from a damaged file', async ({ assert }) => {
    const read = (options: HeicDecoderOptions) =>
      withReadableImage(path, 'image/heic', async () => {}, options)
    const missing = { command: '/missing/heif-dec' }
    const noHevc = { runner: new FakeRunner({ fail: true }) }
    for (const options of [missing, noHevc]) {
      assert.isFalse(await isHeicDecoderAvailable(options))
      const error = await read(options).then(() => null, (reason) => reason)
      assert.instanceOf(error, HeicDecoderUnavailableError)
      assert.equal(error.code, 'E_HEIC_DECODER_UNAVAILABLE')
      assert.instanceOf(error.cause, CommandExecutionError)
    }
    const damaged = { runner: new FakeRunner({ fail: true, decoders: '- libde265 = libde265\n' }) }
    assert.isTrue(await isHeicDecoderAvailable(damaged))
    assert.equal((await read(damaged).catch((reason) => reason)).code, 'E_COMMAND_EXECUTION_FAILED')
  })

  test('autodetected converters use the shared or their own heif-dec', async ({ assert }) => {
    const [shared, local] = [new FakeRunner(), new FakeRunner()]
    const { converters } = await defineConfig({
      storage: { async write() {}, async read() { return new Uint8Array() }, async remove() {} },
      media: { binaries: { heifDec: { command: '/opt/media/heif-dec', timeout: 5_000 } } },
      converters: {
        shared: { runner: shared, resize: 15, format: 'webp' },
        local: { runner: local, heifDecCommand: '/workspace/heif-dec', timeout: 1_000 },
      },
    }).resolver({} as never)
    const body = await readFile(path)
    const output = await (await converters?.get('shared'))?.convert({ attachment: heic, body })
    await (await converters?.get('local'))?.convert({ attachment: heic, body })

    assert.equal(output?.mimeType, 'image/webp')
    const { width, height } = await sharp(output!.body).metadata()
    assert.deepEqual([width, height], [15, 20])
    assert.include(shared.executions[0], { command: '/opt/media/heif-dec', timeout: 5_000 })
    assert.include(local.executions[0], { command: '/workspace/heif-dec', timeout: 1_000 })
  })

  test('makes an upright variant with the installed heif-dec', async ({ assert }) => {
    const { converters } = await defineConfig({
      storage: { async write() {}, async read() { return new Uint8Array() }, async remove() {} },
      converters: { thumbnail: { resize: 300, format: 'webp' } },
    }).resolver({} as never)
    const output = await (await converters?.get('thumbnail'))?.convert({
      attachment: heic, body: await readFile(path),
    })
    const { width, height } = await sharp(output!.body).metadata()
    assert.deepEqual([width, height], [300, 400])
    const pixels = await sharp(output!.body).resize(1, 4, { fit: 'fill' }).removeAlpha().raw().toBuffer()
    assert.isAbove(pixels[0]!, 200, 'red on top')
    assert.isAbove(pixels[11]!, 200, 'blue at the bottom')
  }).skip(!available, 'Requires heif-dec with an HEVC decoder')
})
