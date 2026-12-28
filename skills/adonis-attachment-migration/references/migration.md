# V5 to v6 procedure

## Inventory and choose per field

Record each legacy table, column, primary key type, stored disk/path convention, and whether
the field is singular or multiple. Sample JSON including variants and empty/null values.
Check existing v6 beta tables before generating anything; do not create duplicates.
Back up database and stored files, and rehearse replacement/deletion against copies.

### Mandatory storage-path audit

Before editing `config/attachment.ts`, inspect the v5 configuration, every selected attachment
decorator, and representative persisted JSON **and physical files**. For each distinct path
convention, record the effective Drive disk and storage root, original folder and naming strategy,
global variant base path, each converter's variant folder, and the complete `path` of one original
and one variant. Retain this audit for the migration review and tests.

Do not infer compatibility from matching a `folder`: the table migration must copy each stored
original and variant `path` and `disk` verbatim, and new v6 writes must match the complete audited
paths. If the samples reveal more than one convention, preserve and test every convention rather
than selecting a representative default.

- Keep singular attachments or collections in their existing JSON columns: use the `/legacy` path
  below. Confirm the installed build exports it. No JSON-to-table migration is required.
- Use default v6 relations, explicit collection positioning or shared blobs: follow the table migration below.
- Mixed models are supported. Select the target per field and exclude retained JSON fields
  from the table migration. Never drop a column still used by `/legacy`.

## Upgrade package, configuration and dependencies

Upgrade the package to the selected v6 release. Verify that a JSON-retention migration can import
`/legacy` from the installed build. Never force an installation past a peer-dependency conflict.
Review the package manifest and lockfile after each installation and stop if unrelated packages
changed.

If the application lacks the provider/command registration, run `node ace configure
@jrmc/adonis-attachment`. Do **not** rerun it expecting an existing `config/attachment.ts` to be
migrated: the configure hook deliberately preserves that file, while it may update `adonisrc.ts`.
Audit and update the existing configuration manually before changing models, including `storage`,
`store`, v5 variant settings, disks, paths, queue and media settings.

### Explicit v6 storage and Lucid integration

V5 applications may rely on Drive defaults without declaring package storage. V6 does not infer
that adapter: configure `storage` explicitly before booting an application that reads or writes
attachments. When the audited v5 files are on Adonis Drive, preserve that behavior with
`storage.drive()`; do not replace it with local storage merely because v6 supports a
local default.

```ts
import { defineConfig, store, storage } from '@jrmc/adonis-attachment'

export default defineConfig({
  storage: storage.drive(),
  store: store.lucid(),
})
```

For table-backed fields, `store: store.lucid()` supplies the repository.
Declare `router.attachments()` explicitly with blob `:id` parameters, defaultDisk or allowed
`disks`, and native middleware. No route is exposed automatically. V5 `:key` routes and
on-demand variant query parameters must be migrated. A `Cannot read properties of undefined (reading 'defaultDisk')` error during
the cutover normally means `storage` was omitted, not that the stored v5 disk is invalid.

For serving, audit every existing file disk before changing route declarations:

- No `router.attachments()` call means no HTTP read route. The former `route` config
  key is removed; replace its prefix with an explicit route path, and replace
  `route: false` by omitting the route declaration.
- With no `disks` option, only resolved defaultDisk is allowed, not every persisted disk.
  Preserve intentional multi-disk exposure with an explicit allowlist.
- Public and private disks require separate allowlists. Private routes need both
  authentication and authorization of the requested blob, including variants.
  A public route must never allow the private disk. Keep private storage inaccessible
  through static public URLs.
- V5 key URLs and on-demand `?variant=` processing are not preserved. Build table-backed
  URLs with Adonis `urlFor` and the original or variant blob ID; use owner-based application routes or
  storage URLs for retained JSON fields. Preserve existing route names explicitly
  with `.as(...)` when the application generates URLs by name.

First resolve the effective v5 option for every field. A value configured by the application or
on its decorator takes precedence over the v5 baseline below; do not overwrite that project
choice with a default from this table. Then compare the resulting value with v6 and make an
explicit v6 setting whenever behaviour differs.

| v5 option | v5 baseline | v6 baseline | Migration rule |
| --- | --- | --- | --- |
| `disk` | unset; Adonis Drive resolves its default disk | the configured storage default, then `fs` | Preserve the actual v5 Drive disk and storage adapter; set `defaultDisk` when needed. |
| `folder` | `'uploads'` | no folder | Set `defaults.folder: 'uploads'` unless the field had its own v5 folder. An omitted v5 folder does **not** mean no folder. |
| `rename` | `true` | generated storage name | Equivalent; retain an explicit project or field override, especially `false` or a callback. |
| `preComputeUrl` | `false` | `false` | Equivalent; retain an explicit project or field override. |
| `meta` | `false` | `false` | Equivalent; retain an explicit project or field override and its extractors/policy. |
| `variants` | `[]` | no variants | Equivalent; retain configured variants and their converters. |
| variant folder | `<original folder>/variants/<original name>` | storage root | Configure root `variant.basePath` and converter folders; see the mapping below. |

v6 additionally defaults `normalizeFileName` to `true`; it had no separate v5 option. Preserve
the storage adapter, disk names and paths; do not silently replace Drive with local storage.
Carry executable paths/timeouts into `media.binaries`, and keep `media.metadata` or
`media.metadataPolicy` only when the application uses them.

### Variant folders

V6 replaces v5's global `variant` setting with root `variant.basePath`. It prefixes every
generated variant. A converter `folder` is the subfolder inside that prefix, rather than an
absolute final folder. Both values accept attachment templates such as `:id` or `:name`, or an
async callback receiving `{ attachment }`. Those fields are from the source attachment, not a
Lucid owner, because a table-backed blob can be shared by several owners.

For every migrated v5 converter, set `folder: ':name'` unless its v5 behavior deliberately did
not include the original name. V5 used the original storage name as the variant namespace;
`:name` keeps that value verbatim, including its extension, so variants from distinct originals
remain isolated.

| Effective v5 `variant` configuration | V5 variant folder | v6 migration |
| --- | --- | --- |
| omitted | `<original folder>/variants/<original name>` | Set `variant.basePath` to a callback deriving `<original folder>/variants`; set converter `folder: ':name'`. |
| `{ basePath }` | `<basePath>/<original folder>/<original name>` | Set `variant.basePath` to a callback combining `basePath` and the original folder; set converter `folder: ':name'`. |
| `{ ignoreFolder: true }` | `<original name>` | Set converter `folder: ':name'`. |
| `{ basePath, ignoreFolder: true }` | `<basePath>/<original name>` | Set `variant.basePath: basePath` and converter `folder: ':name'`. |

Existing v5 JSON documents already contain their original and variant paths. Keeping them in
`/legacy` preserves those stored paths; this mapping affects variants generated after cutover.

For the common v5 layout below, set both the root base path and the converter namespace:

```text
<original folder>/<original storage name>
<original folder>/variants/<original storage name>/<variant storage name>
```

```ts
import { defineConfig, storage } from '@jrmc/adonis-attachment'

const legacyVariantBasePath = ({ attachment }: { attachment: { path: string } }) => {
  const separator = attachment.path.lastIndexOf('/')
  const folder = separator === -1 ? '' : attachment.path.slice(0, separator)
  return folder ? `${folder}/variants` : 'variants'
}

export default defineConfig({
  storage: storage.drive(),
  variant: { basePath: legacyVariantBasePath },
  converters: {
    thumbnail: { resize: 640, format: 'webp', folder: ':name' },
  },
})
```

`basePath` restores the original directory plus `variants`; `folder: ':name'` restores the
original storage name as the variant namespace. This is an example, not a default: encode the
audited v5 layout when it differs.

### Built-in converters before custom wrappers

Inspect the installed v6 exports before porting a v5 converter import. The former named v5 modules
may have been consolidated. When the v5 converter was standard image, PDF, Office-document, video,
or autodetected preview generation, omit the `converter` loader from its named config entry and let
the package's `AutodetectConverter` select its built-in implementation. Keep `resize`, `format`,
`folder`, timing and binary options in the config entry.

Write a local v6 `Converter` handler only for application-specific transformation logic that the
installed package cannot express. Do not wrap a package converter merely to re-expose it under the
old v5 import path. Verify actual output MIME type and extension from the installed version: an
option such as `format` is not necessarily supported by every media converter. If a native output
differs from a required v5 result, report the compatibility difference before adding a custom
transformation.

### Removed v5 type paths and converter output

The v5 `/types/config`, `/types/converter`, and `/types/input` import paths are not exported by
v6. Import `InferConverters` from the package root and `ConverterAttributes` from
`@jrmc/adonis-attachment/converters/converter` when migrating a custom converter. A v6 converter
returns an object, not a bare `Buffer`:

```ts
import type { ConverterAttributes } from '@jrmc/adonis-attachment/converters/converter'

async function convert({ input }: ConverterAttributes) {
  return {
    data: { type: 'buffer' as const, buffer: await input.toBuffer() },
    fileName: 'thumbnail.webp',
    mimeType: 'image/webp',
  }
}
```

Install only what the resulting v6 configuration needs: `sharp` for image variants or technical
metadata, `exifreader` for EXIF/GPS, `blurhash` with `sharp` when enabled, `@adonisjs/drive` for
Drive storage and `@adonisjs/queue` for an external queue. A video, PDF or Office configuration
also requires ffmpeg, Poppler or LibreOffice in the deployment runtime; verify those executables
instead of installing them implicitly. Preserve the chosen queue connection, and ensure an
external worker loads the same configuration and forwards jobs to
`createAttachmentProcessor(app)`.

## Keep a singular JSON field with `/legacy`

Keep `users.avatar` nullable JSON and its existing files. Do not run
`make:attachments-table` or the JSON-to-table script for this field. If the existing
`config/attachment.ts` is v5, upgrade its settings manually; the configure hook will preserve it.

```ts
import { BaseModel, column } from '@adonisjs/lucid/orm'
import { attachment, attachmentManager, type Attachment } from '@jrmc/adonis-attachment/legacy'

export class User extends BaseModel {
  @column({ isPrimary: true }) declare id: number
  @attachment<User>({ folder: (user) => `users/${user.id}`, meta: true })
  declare avatar: Attachment | null
}

export async function replaceAvatar(user: User, validatedImageBytes: Uint8Array) {
  user.avatar = await attachmentManager.createFromBuffer(validatedImageBytes, 'avatar.jpg')
  await user.save()
  return user.serialize()
}
```

The decorator, `Attachment` type and manager all come from `/legacy`, not the root or
`/lucid`. A matching `@column()` inherited from a generated schema base class or mixin is
claimed automatically by the legacy decorator on the concrete model. Keep the physical SQL
column and generated TypeScript field; no `skipColumns` rule is needed. Only specify `columnName`
when the physical column differs from Lucid's naming convention. Callbacks receive the model;
legacy `rename` receives `(model, field, originalName)`. Assign a new draft or null directly,
not through `fill`/`merge`, and save the owner. Persisted attachments cannot be shared by
assignment to another field because JSON has no global file reference counts.

In `config/attachment.ts`, register
`store: store.lucid({ legacy: { models: { users: () => import('#models/user') } } })`.
The key matches logical owner `type` (model table by default), enabling jobs to reload
the current JSON. It creates no tables and is not a global storage-mode switch. Keep
Lucid enabled; `integrations.lucid.jsonModels` has been removed. No `/lucid` decorator
accepts `persistence: 'json'` and `AttachmentRelation<'json'>` is not a supported type.

Variants and deferred metadata use v6 converters/media settings and support both memory
and external queues. Existing external jobs forward their complete `AttachmentJob` to
`createAttachmentProcessor(app)` from the package root; the same registry must be available
in the worker. Memory is the non-durable default, without automatic retry. The shared
`AttachmentRegenerator` supports registered legacy fields via `.row()` / `.model()`;
there is no legacy `avatar.regenerateVariants()` method.

`getUrl()`, `getVariant()`, original/variant `meta` edits followed by owner save, and
automatic serialization are supported. Getters use loaded JSON, so refresh after jobs
finish (save pending edits first) or fetch a new model. Metadata merges independent keys
under an owner-row lock; conflicting edits raise `AttachmentMetadataConflictError` from
`/legacy`. Fetch fresh state and reconcile rather than blindly replaying a stale save.
The implementation does not rely on `JSON_SET` or an additional lock table/library.

Stop v5 writers AND workers before cutover. Retain file and database backups: old JSON is
read in place and IDs may be backfilled on mutation; full downgrade compatibility after
new writes is not promised. Audit shared historical file paths before cleanup tests.
Check serialization/transformers: `serializeAs` is supported, but old `keyId`/`getKeyId()`,
v5 key-based routes, manual variant insertion/deletion and all v5 overloads are not.
The built-in blob-ID route cannot resolve JSON fields; use storage URLs or an authorized
owner-based route and omit `router.attachments()` for JSON-only apps.

Reads keep their v5 names on `/legacy`: `getBytes()`, `getBuffer()` and `getStream()`.
`getStream()` requires 6.1.0 or later.

## Keep a JSON collection

Use `/legacy` `@attachments()` with `Attachment[] | null`, without `@column()`. Keep the
existing array column and files; do not include it in the table migration iterator.
Append validated files using
`user.gallery = [...(user.gallery ?? []), ...await attachmentManager.createFromFiles(files)]`
and save. Native `push`, removal via `filter`/`splice`, and reassignment are supported.
Retained items keep their order; new drafts append. Reordering, duplicates and foreign
persisted items are rejected. Do not introduce relation `move()`/`addMany()` calls.

Array edits merge membership changes against the loaded snapshot. Concurrent additions
survive, and concurrently removed items are not resurrected. `[]` removes loaded items;
`null` explicitly clears the current field. Test this distinction during cutover.
Custom `serialize` applies per attachment, like v5. Variants, blurhash and original/variant
`meta` edits use the same processing registry and save lifecycle as singular fields.
Regenerate with `AttachmentRegenerator.row/model` selecting `gallery`, then refresh after jobs.

## Migrate selected fields to tables: target schema

After explicitly installing the chosen v6 release and manually upgrading an existing
`config/attachment.ts`, generate the target schema and mapping script:

```sh
node ace make:attachments-table
node ace migration:run
node ace make:attachment-v5-migration
```

Run `node ace configure @jrmc/adonis-attachment` before these commands only if provider/command
registration is missing; it is not a configuration-upgrade step.

Run schema/data commands only in the approved environment. `store.lucid({ tableName })`
controls the blob name; its singular form plus `_links` controls the links. The schema stub
uses `AttachmentSchemaService`, not a hand-maintained copy of the table definitions.

The generated data script lives in `database/scripts/<timestamp>_migrate_v5_attachments.ts`.
`--disk=s3` sets its fallback disk; `--folder=...` changes the script destination, not file
storage paths. Verify that existing disk names resolve in the new storage backend.

## Map legacy records

Replace the generated iterator, retaining the script's exported async function and writer.
This complete iterator example assumes numeric `users.id` and that BOTH JSON `avatar`
and `gallery` were selected for table migration. Omit any fields retained through `/legacy`:

```ts
import db from '@adonisjs/lucid/services/db'
import type { LegacyAttachmentMigrationRecord } from '@jrmc/adonis-attachment/lucid'

export async function* legacyAttachmentRecords(): AsyncGenerator<LegacyAttachmentMigrationRecord> {
  let cursor: number | undefined
  while (true) {
    const query = db.from('users').select('id', 'avatar', 'gallery').orderBy('id').limit(100)
    if (cursor !== undefined) query.where('id', '>', cursor)
    const rows = await query
    if (!rows.length) break
    for (const row of rows) {
      yield { owner: { type: 'users', id: String(row.id), field: 'avatar' }, kind: 'one', value: row.avatar }
      yield { owner: { type: 'users', id: String(row.id), field: 'gallery' }, kind: 'many', value: row.gallery }
    }
    cursor = rows[rows.length - 1].id
  }
}
```

Adapt pagination for other primary keys. Owner `type` must match the new model's table
or explicit decorator `type`; `field` is the model property. Singular values may be objects
or serialized JSON. Collections may be arrays or serialized arrays, preserving order; when
yielding individual collection items, set `kind: 'many'` and `position` on every item.
Empty/null values are skipped. A collection's `owner_key` is null; positions are zero-based.

`migrateLegacyAttachmentRecords` converts values to `{ blobs, links }` and calls the writer.
The generated writer inserts both inside a transaction with `AttachmentModel` and
`AttachmentLinkModel`. Its default batch threshold is 100 blob rows including variants;
a complete source record may exceed it. V5 `meta` is copied into v6 `metadata` unchanged.
Original/variant counters are separate. Files are not moved or deleted by this migration.

## Execute inside Adonis

Generate an application Ace command with `node ace make:command migrate_attachments`.
Set `static commandName = 'attachments:migrate-v5'` and
`static options = { startApp: true }`. In `run()`, dynamically import the actual generated
script and await its default export. Dynamic import keeps database service loading after boot.
Run `node ace attachments:migrate-v5`; do not execute the data script directly with Node.

Older generated scripts with `void main()` must instead export their async main function
and stop executing on import before using this pattern. There is no built-in dry-run flag:
a rehearsal writes real rows to the staging database.

On failure, committed earlier batches remain. Restore the pre-migration staging snapshot
before a full rehearsal replay. Production resumption requires a durable ledger/checkpoint
committed with the data; the example's iterator cursor is not durable. Replaying can duplicate
collection links or violate singular uniqueness. Do not delete originals during recovery.

## Adapt application code for table relations

| V5 | V6 table-backed `/lucid` |
| --- | --- |
| JSON column decorated as attachment | `/lucid` relation decorator; no attachment JSON column |
| `Attachment` or array property | `AttachmentRelation` / `AttachmentCollectionRelation` |
| `user.avatar = await createFromFile(...)` | `user.avatar.set(draft); await user.save()` |
| Assign null / array | `detach()` / `addMany()` or `replaceAll()`, then owner save |
| Positional filename in source methods | `{ originalName: 'photo.jpg' }` options object |
| Root decorators and old `/types/...` imports | Decorators/types from `/lucid`; file data/services from root |
| Global file options | `defaults`, overridden by decorator then manager call |
| `serializeAs`, automatic attachment JSON | Explicit application response/view data |
| `avatar.getUrl()` / `getVariant()` | Use table `avatar.getUrl(key?)` for public URLs (`string \| null`); use `variants()` for blob metadata. Opt into `{ fallback: 'original' }` only for absent variant records. Verify the installed beta exposes `getUrl`. |
| `avatar.getBytes()` / `getBuffer()` / `getStream()` | Same methods on the blob model: `(await user.avatar.get())?.attachment`. For plain data, `attachmentService.read()` / `readStream()`. Prefer streams for large files. Requires 6.1.0 or later. |
| `router.attachments()` | Explicit `router.attachments()` with defaultDisk or allowed disks and native middleware |
| V5 queue callbacks | Memory `onFailure`, or named connections and external job processor |
| `RegenerateService` | `/lucid` `AttachmentRegenerator` or relation `regenerateVariants()` |

Drive is optional; local filesystem is now the default. Preserve Drive configuration if
legacy disk/path values depend on it. Converter config retains named lazy loaders, but v6
handlers receive `{ attachment, input, context, options }` and return a file, stream or
buffer in `data` with a filename and MIME type. Shared binaries belong in `media.binaries`.

Root `attachment` / `attachments` decorators, `getKeyId()`, and v5 converter imports are not
compatibility shims for table-backed fields: replace them with decorators and relation methods
from `/lucid`, the explicit blob-ID route above, and a named converter configuration without `converter`
when `AutodetectConverter` covers the former standard behavior. Do not keep root decorators alongside their `/lucid` replacements. Update existing
`router.attachments()` paths to blob IDs and verify disk restrictions and authorization.

Verify migrated original and variant `path`/`disk` values against the recorded v5 JSON samples.
For every distinct audited convention, upload a new fixture and compare its complete original and
variant paths with the recorded v5 pattern. Matching folders alone is insufficient. Also verify
metadata/GPS/blurhash, collection order and link IDs, URLs and private-file authorization, and
queue processing before enabling new writes.
Pause legacy writes during final cutover or implement explicit reconciliation. Retain old
JSON until verification; do not drop it as an automatic side effect of changing decorators.

## Final authorized table cutover

After the table migration and `attachments:migrate-v5` command have been reviewed on a staging
copy, back up the production database and storage, stop v5 writers/workers, and deploy the v6
code and worker configuration. The approved operator then runs these commands in order:

```sh
node ace migration:run
node ace attachments:migrate-v5
```

The first creates or upgrades the attachment tables; the second executes the reviewed mapping
script and writes the blob/link rows. Do not enable v6 writers until its result, complete original
and variant paths, collection order, reads and queue processing have been checked. Keep the JSON
columns and stored files for rollback until that verification is complete.
