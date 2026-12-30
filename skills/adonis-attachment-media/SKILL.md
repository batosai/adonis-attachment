---
name: adonis-attachment-media
description: Use when configuring @jrmc/adonis-attachment v6 variants, converters, metadata, blurhash, memory or external queues, regeneration, or media processing failures for table-backed relations or legacy JSON fields in an AdonisJS application.
metadata:
  package: "@jrmc/adonis-attachment"
  major-version: "6"
  version: "2026-11-20.1"
---

# Attachment v6 media processing

Target the consuming AdonisJS 7 / Node.js 24+ application. Check installed package version,
existing config, enabled variants, metadata policy, storage, and worker before changing them.
Identify table-backed `/lucid` relations versus `/legacy` JSON fields and arrays. The v6
legacy facade still uses v6 media/queue configuration, not v5 queue APIs. Read
[media and worker recipes](references/media.md) for concrete configuration and diagnostics.

Prefer the root `store`, `storage`, and `queue` helpers when writing or updating
configuration: `store.lucid()`, `storage.local()`, `storage.drive()`, `queue.memory()`,
and `queue.adonis({ job })`. Pass options to override defaults; Adonis Queue always
requires an application job. Reserve classes and constructors for standalone processing,
custom adapters, or APIs unavailable through these helpers. Keep existing working class
configurations unless the task calls for updating them. Check that the installed version
exports the helpers before using them.

Select the data store explicitly: `store: store.lucid()` for tables, or
`store.lucid({ legacy: { models } })` for mixed/legacy fields. Import
`store` from the package root. No Lucid auto-detection remains. The old root `integrations`, `repository`,
`processor` and `media.metadataPersister` config keys must be migrated to `store`.
External jobs use `createAttachmentProcessor(app)` from the root and the same store.
Verify installed beta declarations before applying these newer config APIs.

## Choose the smallest workflow

- Named `converters` plus field `variants` is enough for common conversions. Omitting
  `converter` selects autodetect; `make:converter` is for custom processing, not required setup.
- With Lucid, drafts staged on relations or assigned to legacy fields are written on owner save; variant jobs are queued
  after commit. No variant is guaranteed to exist when the upload response arrives.
- Preview URLs do not expose an HTTP endpoint automatically. Declare `router.attachments()`
  explicitly when serving blobs through Adonis; each route must allow the stored disk of
  the original or variant. Private routes require application authentication and per-file
  authorization. Remove obsolete `route` config; do not rely on v5 `?variant=` generation.
- For singular table relation previews, use `getUrl('thumbnail', { fallback: 'original' })`
  when the UI can display the original MIME type. Fallback covers an absent variant record
  only; a persisted variant without a public URL returns `null`, and storage errors propagate.
- `meta: true` enables metadata independently of variants. Default image extraction uses
  Sharp, then EXIF where supported; SVG uses Sharp only. GPS normalization is built in.
- PDF metadata requires `pdfinfo`; a PDF thumbnail requires `pdftoppm`. Video metadata
  requires `ffprobe`; video thumbnails require `ffmpeg`. Do not confuse these executables.
- HEIC/HEIF variants require `heif-dec` with an HEVC decoder, unless Sharp was built with HEVC
  support. In custom converters, wrap Sharp reads of an original in `withReadableImage()`; check
  a server with `isHeicDecoderAvailable()`. Both come from `/media/heic`.
- DOCX originals currently have no metadata extractor. Document thumbnails can still use
  LibreOffice and Poppler. No extracted metadata is different from a processing error.
- A missing dependency or corrupt supported file raises an error; unsupported MIME types
  are skipped. Blurhash alone is best-effort and may be absent without failing the variant.
- Queue follows storage/store: prefer the `queue` helpers; instances and custom factories remain supported.
  Use `queue.memory({ concurrency, onFailure })` or
  `queue.adonis({ job, queueName })` from the root. Custom factories
  receive `(app, context)` and optional `context.handler`; run it only after config resolves.
- Use `variant.concurrency` to limit parallel variants per attachment. Use a
  `queueName(job, { mimeType })` callback to route whole Adonis jobs by media type.
- Configure `queue.default` and `queue.connections` for environment selection. Memory is
  the fallback when queue is omitted, in-process, non-durable, and has no automatic retry.
- Legacy supports BOTH memory and external workers. Register trusted model loaders in
  `store: store.lucid({ legacy: { models } })` for variants/deferred metadata; keep Lucid enabled. The same
  `createAttachmentProcessor(app)` worker factory handles both persistence modes.
- Legacy getters read a loaded snapshot. Refresh after jobs finish, without discarding
  pending edits. Regenerate via shared `AttachmentRegenerator.row/model`, not a legacy
  `avatar.regenerateVariants()` method; do not import internal JSON stores or workers.
- Outside Lucid, the application owns rows, cleanup, and post-commit scheduling. A generic
  generator alone does not provide variant persistence or replacement semantics.

## Verify the result

Test an actual input of the affected format, not only a fake converter. Inspect the original,
variant rows or owner JSON, stored bytes, and extracted fields. Test missing/corrupt input
and queue errors, including a fresh worker with no previously loaded owner model.
Use `MemoryAttachmentQueue.drain()` with `onFailure` assertions in queue tests, not sleeps.
Do not hide failures with blanket catches or add SVG to EXIF support to make a test pass.

For custom video processing with file-backed input and output, see the
`defineSourceConverter()` workflow in [the media reference](references/media.md).
