---
name: adonis-attachment
description: Use when integrating @jrmc/adonis-attachment v6 into an AdonisJS application for uploads, table-backed Lucid relations, legacy JSON fields and collections, custom persistence, replacement, deletion, and public or private file URLs.
metadata:
  package: "@jrmc/adonis-attachment"
  major-version: "6"
  version: "2026-12-12.1"
---

# Attachment v6 application integration

Use this skill in the consuming application, not to develop the package itself.
Target AdonisJS 7 and Node.js 24+. Check the installed package version, lockfile,
`adonisrc.ts`, `config/attachment.ts`, storage, and model before changing them.
For an installed v5, do not apply these APIs without an explicit upgrade task.
Preserve existing configuration and the application's chosen ORM and storage.

Read [application workflows](references/workflows.md) for installation, validated uploads,
table-backed singular/collection relations, and URLs. Read [legacy JSON fields](references/legacy.md)
when retaining a JSON column or using `/legacy`. Read
[custom persistence](references/persistence.md) when Lucid is not being used for attachments.
Read [read routes and disk isolation](references/serving.md) for explicit router declarations,
public/private disks, middleware, or migration from the old `route` configuration.

Prefer the root `store`, `storage`, and `queue` helpers when writing or updating
configuration: `store.lucid()`, `storage.local()`, `storage.drive()`, `queue.memory()`,
and `queue.adonis({ job })`. Pass options to override defaults; Adonis Queue always
requires an application job. Reserve classes and constructors for standalone processing,
custom adapters, or APIs unavailable through these helpers. Keep existing working class
configurations unless the task calls for updating them. Check that the installed version
exports the helpers before using them.

## Decisions that matter

- Storage, store and queue share instances or `(app, context)` factories. Built-ins use
  `store`, `storage`, and `queue` helpers from the package root for defaults and overrides. Existing class factories remain supported. Queue defaults to memory;
  store defaults to disabled; storage is required. Queue driver shortcuts and named
  connections still work. Inspect the installed beta exports before using new factories.

- The package is `@jrmc/adonis-attachment` (singular), even when the task says "attachments".
- Core is required; Drive, Lucid, and Adonis Queue are optional. Default storage is
  `storage.local()`, not Drive. Select `store: store.lucid()` from the package root explicitly for Lucid data; the default stub uses `store: false`.
- Choose the field's persistence before editing its model or schema. `/lucid` is the default
  table-backed API; `/legacy` is a JSON facade requiring Lucid.
  Verify the installed build exports `/legacy`; not every v6 beta does. Do not migrate
  an existing JSON field to tables without an explicit migration decision.
- For table relations, import `attachmentManager` and `attachmentService` from the package root. Import
  `attachment`, `attachments`, `AttachmentRelation`, and `AttachmentCollectionRelation`
  from `@jrmc/adonis-attachment/lucid`. Root `Attachment` is plain persisted file data.
  The internal `src/stores/lucid/` layout does not change the public `/lucid` and `/legacy`
  entry points; use package exports in consuming applications.
  For advanced direct instantiation, storage classes remain root exports or available from
  `/storages/local-file` and `/storages/adonis-drive`.
- Root `attachmentService` exposes `read()`, `readStream()` and URL methods. `AttachmentModel`
  (`link.attachment`) offers `getBytes()`, `getBuffer()` and `getStream()`. These read
  methods require 6.1.0 or later. For create/remove/scheduling use the
  typed full service from `await app.container.make('jrmc.attachment')` inside the booted app.
- Root `createFrom*` returns an `AttachmentDraft`, not a written file. Use `draft.persist()`
  manually, or stage it with relation methods and save the owner. Do not assign a draft
  to a table relation, and do not add a JSON column for the `/lucid` decorator.
- Legacy uses `attachment`, `Attachment`, and `attachmentManager` from `/legacy`, direct
  assignment, then owner save. Keep the JSON column without a second `@column()` decorator.
  Legacy collections use `attachments` and `Attachment[] | null`, normal array edits and
  `createFromFiles()`, without reordering. Do not invent `AttachmentRelation<'json'>`
  or `persistence: 'json'` on `/lucid` decorators.
- Table relation `set`, `attach`, `detach`, `addMany`, `move`, and `clear` stage changes. `owner.save()`
  flushes them. Explicit relation `persist()` requires an already persisted owner.
- Options resolve per field: manager call > decorator > `defaults`. `undefined` inherits;
  `null` clears inheritance and restores the fallback; use `false` to disable a boolean.
- Root `integrations`, `repository`, `processor` and `media.metadataPersister` are removed.
  Use `store` capabilities (`repository`, optional `persistence`, `metadataPersister`, `variants`)
  and the advanced `jobHandler` override. Never rely on Lucid auto-detection.
- Table defaults are `adonis_attachments` and `adonis_attachment_links`. Configure their names via
  `store.lucid({ tableName })`; the link name is its singular form plus `_links`.
  Configuration never renames an existing database table.
- Table `get()` and collection `all()` return links with a preloaded `.attachment` blob.
  Collection `move/remove` take link IDs. `attachExisting/addExisting` and file routes take blob IDs.
- No read route is exposed automatically. Declare `router.attachments()` explicitly; it
  allows only defaultDisk unless `disks` is provided. Name routes with `.as(...)` and use
  AdonisJS 7 `urlFor` to generate URLs; do not concatenate paths or pre-encode parameters.
  Remove the old `route` config key.
  For private files, restrict allowed disks and apply authentication plus per-file
  authorization; keep the storage private too. The route resolves blob IDs, not legacy JSON.
- Table single `variants()` returns blob models, not links. Relations are not automatically
  serialized into API responses; construct the application's response explicitly.
- For singular table relations, prefer `getUrl(variant?, options?)` for public storage URLs.
  It returns `string | null`; `{ fallback: 'original' }` uses the original only when the
  variant record is absent. It does not require `preComputeUrl` or build a file-route URL.
- Legacy serializes automatically, exposes `getUrl()` / `getVariant()` and mutable `meta`.
  Register its model loaders in `store: store.lucid({ legacy: { models } })` for variants/deferred metadata
  with either memory or external queues; do not use the removed `integrations.lucid.jsonModels`.

## Verification

Validate the upload in the application before creating a draft. Exercise create, read,
replace, delete, collection ordering where supported, and the relevant failure path. Check
database rows or owner JSON and stored bytes. Use the consuming project's typecheck and tests; avoid destructive
schema resets or real production file deletion merely to test integration.
When API details differ across beta releases, inspect the installed public declarations
instead of guessing or importing unpublished `src` modules.
