# Media and worker recipes

## Shared converter configuration

```ts
import { defineConfig, type InferConverters, store, storage } from '@jrmc/adonis-attachment'

const config = defineConfig({
  storage: storage.local(),
  store: store.lucid(),
  converters: {
    thumbnail: {
      resize: { width: 320, fit: 'cover' },
      format: { format: 'webp', options: { quality: 82 } },
      autoOrient: true,
      blurhash: true,
    },
  },
})
export default config
declare module '@jrmc/adonis-attachment' {
  interface AttachmentVariants extends InferConverters<typeof config> {}
}
```

Merge this into the application's existing config and augmentation. Install `sharp` for
image conversion and `blurhash` if enabled. Enable the key with
`@attachment({ variants: ['thumbnail'] })` on an `AttachmentRelation` imported from `/lucid`,
or in `defaults.variants`, or in manager source options (highest priority).
After `user.avatar.set(draft); await user.save()`, read `await user.avatar.variants()`.
Those are blob models; find by `.variantKey` and read `.blurhash` for variant metadata.
For public storage URLs, prefer `await user.avatar.getUrl('thumbnail')`. When the UI can
display the original MIME type while processing, use
`await user.avatar.getUrl('thumbnail', { fallback: 'original' })`.
The method returns `string | null` without requiring `preComputeUrl`. Fallback covers
only an absent variant record; missing public URLs return `null` and storage errors propagate.
Verify the installed beta exposes this method. For route URLs, pass the blob `.id` to Adonis `urlFor` with the declared route name;
do not concatenate a URL or pre-encode the optional filename.
Declare `router.attachments()` explicitly: it allows defaultDisk unless `disks` is supplied.
Private routes require authentication and per-file authorization middleware, and private
storage must have no public static access. Use the variant blob ID in route URLs; the
route does not generate an absent variant from `?variant=`. Remove the old `route` config
key. Verify disk filtering for both original and variant before changing preview logic.
For legacy JSON fields, use the separate recipe below instead of these relation methods.

Autodetect chooses Sharp for image inputs, ffmpeg for videos, Poppler for PDFs, and
LibreOffice then Poppler for Office documents. Image auto-orientation defaults to true.
For a video frame use converter `startTime: 12` (seconds); the direct ffmpeg adapter uses
`time: 12`. Video output is jpeg/png/webp; PDF and Office thumbnails are PNG.
Formats and encoder options are typed. Keep the application's `InferConverters` augmentation
so converter keys remain typed in source options, decorators, and regeneration.

## Legacy JSON variants and metadata

First verify the installed build exports `/legacy`; not every v6 beta includes this
facade. Use the same v6 converters, media dependencies and
queue configuration as table-backed relations, but import the decorator, `Attachment`
type and upload manager from `/legacy`. New uploads use direct assignment then owner save.
Legacy collections use `@attachments()` with `Attachment[] | null`; append drafts and
remove items with normal array operations, then save. There is no reordering or manual
variant insertion/deletion API. Each collection item supports `getVariant()`, `meta` and
blurhash. Select `attributes: ['gallery']` with `AttachmentRegenerator.row/model` to
regenerate all items; the array itself has no `regenerateVariants()` method.

Register `store: store.lucid({ legacy: { models } })` so variants/deferred metadata can reload current
owner JSON in the app AND a fresh worker. Keys match the decorator's logical `type`
(the model table by default). Keep Lucid enabled. The registry creates no tables and
does not select field persistence. Do not use removed `integrations.lucid.jsonModels`,
`AttachmentRelation<'json'>`, or internal JSON imports.

This combined example is self-contained. In a real app, keep the model in its own file
and use `users: () => import('#models/user')` in the config registry. Merge converters
and storage into existing configuration rather than replacing it.

```ts

import { BaseModel, column } from '@adonisjs/lucid/orm'
import { defineConfig, store, storage } from '@jrmc/adonis-attachment'
import { attachment, type Attachment } from '@jrmc/adonis-attachment/legacy'
import { AttachmentRegenerator } from '@jrmc/adonis-attachment/lucid'

export class User extends BaseModel {
  @column({ isPrimary: true }) declare id: number
  @attachment({ variants: ['thumbnail'], meta: true }) declare avatar: Attachment | null
}

export const config = defineConfig({
  storage: storage.local(),
  store: store.lucid({ legacy: { models: { users: async () => ({ default: User }) } } }),
  converters: { thumbnail: { resize: { width: 320 }, format: { format: 'webp' } } },
  media: { metadataPolicy: { mode: 'deferred' } },
})

export async function enqueueAvatarRegeneration(user: User) {
  await new AttachmentRegenerator()
    .row(user, { attributes: ['avatar'], variants: ['thumbnail'] })
    .run()
}

// Call once background work has completed and the model has no pending local edits.
export async function readGeneratedAvatar(user: User) {
  await user.refresh()
  return {
    metadata: user.avatar?.meta,
    thumbnail: user.avatar?.getVariant('thumbnail'),
    thumbnailUrl: await user.avatar?.getUrl('thumbnail'),
  }
}
```

`getVariant()` reads the loaded JSON without SQL; it may return null while work is pending.
Refresh or fetch a fresh model after jobs, not before completion. Refresh rejects pending
edits: save first or fetch a separate instance. Mutate original/variant `.meta` then save
the owner. Independent metadata keys merge under an owner-row lock; conflicts raise
`AttachmentMetadataConflictError` from `/legacy`, requiring fresh state and reconciliation.
File properties and the variants array are read-only. The built-in table blob-ID route
cannot resolve legacy JSON fields; use storage URLs or an authorized owner-based route.

Both default memory processing and the external forwarding job below work for legacy.
Forward the complete job/reference, not just a blob ID. The model registry lets the
processor reload the target and avoid attaching results to a replaced file. Custom
repositories, metadata persisters or processors take responsibility for their own wiring.

## Metadata and binaries

Set `meta: true` in manager options, the relation decorator, or `defaults`. No custom
`media.metadata` array is needed for the built-in profile:

- Image technical fields: install `sharp`; SVG is included and bypasses EXIF.
- Image EXIF/GPS: install `exifreader`. Expanded GPS is normalized automatically.
- Audio/video metadata: `ffprobe`. PDF metadata: `pdfinfo`.
- DOCX: stored without extracted metadata; not an error on its own.

Available fields include dimension, orientation, date, host, gps, duration, videoCodec,
audioCodec, pages, version, bitRate, format, density, hasAlpha, and pageHeight, depending
on the source. Known `metadata` supplied by the application wins over extracted fields.
Extractors run in order and merge top-level fields. Dependencies load only for matching inputs.

Shared paths belong in `media.binaries`: keys are `ffmpeg`, `ffprobe`, `pdftoppm`, `pdfinfo`,
`soffice` and `heifDec`, each with `{ command, timeout? }`. Commands can be names on PATH or absolute
paths. Keep `timeout` in milliseconds. Do not use v5's global `bin` keys.
For autodetect, per-converter commands/timeouts override shared binary settings.

Metadata is synchronous by default: catch failures around `draft.persist()` or `user.save()`.
For deferred extraction set `media.metadataPolicy: { mode: 'deferred' }`; Lucid schedules
after commit. `metadataPolicy.variants: false` disables variant extraction only.
Outside Lucid, supply `store.metadataPersister` and schedule after your row commits.

`media.metadata` replaces the whole profile. Customize only when needed using
`createDefaultMetadataExtractors` from `/media/metadata`; options `sharp`, `exif`, `ffprobe`,
and `pdfinfo` accept false to disable that extractor. `createSharpMetadataExtractor(sharp)`
from `/media/sharp` accepts the real imported Sharp function without a double cast.

## Custom converters

Run `node ace make:converter thumbnail` only when custom code is required. The generated
stub is initially pass-through: changing MIME or extension alone is not conversion.

```ts
import { Converter, type ConverterAttributes } from '@jrmc/adonis-attachment'
import sharp from 'sharp'

export default class ThumbnailConverter extends Converter {
  async handle({ input }: ConverterAttributes) {
    return {
      data: { type: 'buffer' as const, buffer: await sharp(await input.toBuffer()).rotate().resize(320).webp().toBuffer() },
      fileName: 'thumbnail.webp',
      mimeType: 'image/webp',
    }
  }
}
```

Register with `converter: () => import('#converters/thumbnail_converter')` under a named
converter key. `Converter` is a named root export, not the root default export. A handler
receives `{ attachment, input, context, options }`, returns a `data` payload with filename/MIME, or undefined
to skip. Use `Converter<CustomOptions>` and `ConverterConfig<CustomOptions>` for typed options.

## Connections and workers

Add `ATTACHMENT_QUEUE: Env.schema.enum.optional(['memory', 'background'] as const)` to the
existing `start/env.ts` schema. Import `env` from `#start/env` in attachment config, then set
`queue.default: env.get('ATTACHMENT_QUEUE', 'memory')`. Declare `connections.memory` with
`queue.memory({ concurrency: 1, onFailure(job, error) { console.error(job.type, error) } })`.
Default must match a connection key; unknown names fail boot rather than silently falling back.

An external connection is `queue.adonis({ job: GenerateAttachmentVariants,
queueName: 'attachments' })`. The connection name `background` is distinct from the native
queue destination. Only the selected connection is initialized, but top-level JS imports
still run. Use an async connection factory with a dynamic job import returning
`queue.adonis({ job: GenerateAttachmentVariants, queueName: 'attachments' })(app, context)`
from an async `(app, context)` factory to defer the job import.

Configure `@adonisjs/queue` first, create the forwarding job with
`node ace make:job generate_attachment_variants`, and forward its `AttachmentJob` payload:

```ts
import app from '@adonisjs/core/services/app'
import { Job } from '@adonisjs/queue'
import type { AttachmentJob } from '@jrmc/adonis-attachment'
import { createAttachmentProcessor } from '@jrmc/adonis-attachment'

const processor = createAttachmentProcessor(app)
export default class GenerateAttachmentVariants extends Job<AttachmentJob> {
  async execute() {
    await processor.process(this.payload)
  }
}
```

Run `node ace queue:work --queue=attachments`. Worker database/storage access and media
dependencies must match the application. A native `Job.options.queue` takes precedence
over Attachment's `queueName`. The default memory driver automatically wires processing through the selected store;
external workers need the factory above. Direct queue instances own their handlers. Factories receive optional `context.handler` from the store or `jobHandler`; invoke it only after configuration finishes.

Route whole jobs at dispatch time with `queueName: (job, { mimeType }) =>
job.type === 'generate-variants' && mimeType?.startsWith('video/') ? 'videos' : 'attachments'`.
Use this callback with a forwarding job that leaves `Job.options.queue` unset.
MIME type comes from the original attachment and travels outside the serialized payload.
Use `variant.concurrency: ({ mimeType }) => mimeType.startsWith('image/') ? 2 : 1`
to limit parallel variants per generation request. The worker's concurrency controls
how many jobs run together.

Without Lucid, use a custom store with a repository and a variant-persistence factory
(`variants(service, converters, context)`). Persist `VariantGenerationService.generateAll()` results; rollback
must clean new files, and regeneration must replace rows and clean old files after commit.
Resolve the full service for that generator with `await app.container.make('jrmc.attachment')`;
the root `attachmentService` facade only exposes read and URL methods, not create/remove.
`jobHandler` overrides automatic memory processing. Store capabilities supply the default processor.

## Regeneration, events, and diagnosis

For table relations, `await user.avatar.regenerateVariants(['thumbnail'])` enqueues replacement from the original.
`await post.gallery.regenerateVariants()` covers all persisted collection items. For a
model-wide operation use `new AttachmentRegenerator().model(User, { attributes: ['avatar'],
variants: ['thumbnail'], batchSize: 100, concurrency: 5 }).run()` from `/lucid`.
It enqueues jobs; it does not wait for conversions to finish.
`AttachmentRegenerator.row()` and `.model()` also support registered legacy fields, but
legacy attachments themselves have no `regenerateVariants()` method.

Listen through the Adonis emitter for `attachment:variant_started/completed/failed`,
`attachment:metadata_started/completed/failed`, and `attachment:created/deleted` (expand
the slash shorthand into individual event names). `AttachmentEventPayload` is exported
from the package root. Listeners are observational: their failures do not roll back file work.

Check failures where work executes: sync persistence catch, memory connection `onFailure`,
or external worker logs. Without `onFailure`, memory job failures are silent; drain does
not rethrow them. Unsupported input and absent metadata differ from corrupt input, missing
packages, binary failures, or missing workers. A SVG must never be passed to EXIF.

### Common queue factories

Prefer `queue: queue.memory({ concurrency: 2, onFailure })` for local
processing and `queue: queue.adonis({ job: GenerateAttachmentVariants,
queueName: 'attachments' })` for external jobs. Import `queue` from the package root.
`queue.memory()` and omitted queue use default concurrency 1. Named
connections can contain the same factories; only the selected connection is resolved.
Existing `{ driver: 'memory' }` / `{ driver: 'adonis', job }` declarations remain supported.
Storage, store and queue share the `(app, context)` convention. Their responsibilities and
defaults remain distinct: bytes (required), data persistence (disabled), dispatch (memory).

For custom video converters, default-export an object created with
`defineSourceConverter({ key, async convertSource({ input, context }) { ... } })`.
Use `input.toFile()` for seekable input and `context.createTempFile({ extension: 'mp4' })`
for the output path. Await the tool, then return `data: { type: 'file', path }` with
`fileName` and `mimeType`. The package owns cleanup of context paths after
persistence. Use `input.toStream()` for independent reads and `input.toBuffer({ maxBytes })`
when a dependency needs bytes. The built-in blurhash generator opens image files
directly and resizes them before encoding. Custom generators or extractors that
accept only bytes can still buffer image output.

When importing an existing video for this workflow, keep the source path from
`createFromPath()` or `createFromFile()` available and unchanged until persistence.
The built-in ffprobe extractor reads the original or generated file by path.

Stream and URL imports with a streaming response stage bytes on disk and enforce
the source size limit during transfer. Save the draft or call `draft.discard()`
when abandoning it. Custom HTTP clients exposing only `arrayBuffer()` still buffer.
