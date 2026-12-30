/**
 * @jrmc/adonis-attachment
 *
 * @license MIT
 * @copyright Jeremy Chaufourier <jeremy@chaufourier.fr>
 */

import { access, writeFile } from 'node:fs/promises'

import { AttachmentError, MissingOptionalDependencyError } from '../errors.js'
import { loadOptionalDependency } from '../utils/optional_dependency.js'
import { ConversionWorkspace } from '../variants/conversion_source.js'
import { CommandExecutionError, NodeCommandRunner, type CommandRunner } from './binaries.js'
import type { SharpMetadata } from './sharp.js'

const DEFAULT_TIMEOUT = 60_000

export type HeicDecoderOptions = {
  runner?: CommandRunner
  /** Defaults to `heif-dec`, from libheif. */
  command?: string
  /** Milliseconds, 60 seconds by default. */
  timeout?: number
}

type Sharp = {
  (input: string | Buffer): { metadata(): Promise<SharpMetadata> }
  format?: { heif?: { input?: { fileSuffix?: string[] } } }
}

/** Raised when a HEIC image needs heif-dec and it is missing, or has no HEVC decoder. */
export class HeicDecoderUnavailableError extends AttachmentError {
  static code = 'E_HEIC_DECODER_UNAVAILABLE'

  constructor(command: string, options?: ErrorOptions) {
    super(
      `Cannot decode HEIC images: "${command}" is missing or has no HEVC decoder. ` +
        'Install libheif-examples and libheif-plugin-libde265 (Debian, Ubuntu), ' +
        'libheif-tools and libheif-freeworld (Fedora with RPM Fusion), or libheif (Homebrew)',
      options
    )
    this.name = 'HeicDecoderUnavailableError'
  }
}

/** Tells whether this server can decode HEIC images, through Sharp itself or heif-dec. */
export async function isHeicDecoderAvailable(options: HeicDecoderOptions = {}): Promise<boolean> {
  return readsHeic(await loadSharp()) || hasHevcDecoder(options)
}

/**
 * Gives an image that Sharp can read. The prebuilt Sharp has no HEVC decoder: such a HEIC image is
 * passed as a temporary JPEG, already upright and removed once `read` settles. Any other image is
 * passed as is.
 */
export async function withReadableImage<Source extends string | Uint8Array, T>(
  source: Source,
  mimeType: string,
  read: (image: Source | string) => Promise<T>,
  options: HeicDecoderOptions = {}
): Promise<T> {
  if (mimeType !== 'image/heic' && mimeType !== 'image/heif') return read(source)

  const sharp = await loadSharp()
  if (readsHeic(sharp)) return read(source)
  // A HEIF container may also hold AV1, which Sharp decodes.
  const { compression } = await sharp(
    typeof source === 'string' ? source : Buffer.from(source)
  ).metadata()
  if (compression !== 'hevc') return read(source)

  const workspace = new ConversionWorkspace()
  return workspace.use(async () => read(await decode(source, workspace, options)))
}

async function decode(
  source: string | Uint8Array,
  workspace: ConversionWorkspace,
  options: HeicDecoderOptions
): Promise<string> {
  const command = options.command ?? 'heif-dec'
  let input = source
  if (typeof input !== 'string') {
    input = await workspace.createTempFile({ extension: 'heic' })
    await writeFile(input, source, { mode: 0o600 })
  }
  const output = await workspace.createTempFile({ extension: 'jpg' })

  try {
    await (options.runner ?? new NodeCommandRunner()).run({
      command,
      args: ['--quiet', '-q', '95', input, '-o', output],
      timeout: options.timeout ?? DEFAULT_TIMEOUT,
    })
  } catch (error) {
    // Tell a server that cannot decode any HEIC image from a damaged file.
    if (error instanceof CommandExecutionError && !(await hasHevcDecoder(options))) {
      throw new HeicDecoderUnavailableError(command, { cause: error })
    }
    throw error
  }

  // heif-dec numbers the outputs of a file holding several images: keep the first one.
  return access(output).then(
    () => output,
    () => output.replace(/\.jpg$/, '-1.jpg')
  )
}

async function hasHevcDecoder(options: HeicDecoderOptions): Promise<boolean> {
  try {
    const { stdout } = await (options.runner ?? new NodeCommandRunner()).run({
      command: options.command ?? 'heif-dec',
      args: ['--list-decoders'],
      timeout: options.timeout ?? DEFAULT_TIMEOUT,
    })
    return /^HEIC decoders:\r?\n- /m.test(Buffer.from(stdout).toString())
  } catch (error) {
    if (error instanceof CommandExecutionError && isMissingFile(error.cause)) return false
    throw error
  }
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

/** A Sharp built against a libvips with HEVC support lists the .heic suffix. */
function readsHeic(sharp: Sharp): boolean {
  return sharp.format?.heif?.input?.fileSuffix?.includes('.heic') ?? false
}

async function loadSharp(): Promise<Sharp> {
  const module = await loadOptionalDependency<{ default?: unknown }>('sharp')
  if (typeof module.default !== 'function') {
    throw new MissingOptionalDependencyError('sharp')
  }
  return module.default as Sharp
}
