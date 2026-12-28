<p align="center">
  <a href="https://adonis-attachment.jrmc.dev/">
    <img src="./jrmc.svg" alt="JRMC logo" width="96" height="96">
  </a>
</p>

<h1 align="center">Adonis Attachment</h1>

<p align="center">
  Upload files, generate image variants, and serve them from local or cloud storage in AdonisJS. Use Lucid to attach files to models or manage persistence with your own data store.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@jrmc/adonis-attachment"><img src="https://img.shields.io/npm/v/@jrmc/adonis-attachment" alt="npm version"></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/node/v/@jrmc/adonis-attachment" alt="Node.js version"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/npm/l/@jrmc/adonis-attachment" alt="License"></a>
</p>

<p align="center">
  <a href="https://adonis-attachment.jrmc.dev/">Documentation</a> ·
  <a href="https://adonis-attachment.jrmc.dev/migration/from-v5">Migration from v5</a> ·
  <a href="https://adonis-attachment.jrmc.dev/changelog">Changelog</a>
</p>

**Adonis Attachment v6** is the stable release for AdonisJS 7 and requires Node.js 24.x.

**Adonis Attachment v5** remains maintained and supports AdonisJS 6. For AdonisJS 6 projects, install `@jrmc/adonis-attachment@5` and see the [v5 documentation](https://v5.adonis-attachment.jrmc.dev/).

## What's new in v6

Version 6 separates file storage, database persistence, and processing so you can choose the integrations your application needs.

- **Lucid is now optional.** Create and store attachments without an ORM, then save their data wherever you need. See [custom persistence](https://adonis-attachment.jrmc.dev/guide/custom-persistence).
- **Storage works independently of Drive.** Local filesystem storage is included by default. Use AdonisJS Drive for cloud disks, or provide your own storage adapter.
- **Creation and storage happen in two steps.** The manager creates a draft; `draft.persist()` writes the file and returns its attachment data. With Lucid, saving the model handles this step for you.
- **Lucid gets a relation API.** Dedicated attachment and ownership tables support singular attachments, collections, and sharing a file between records. Use methods such as `set()`, `get()`, and `detach()` to manage relations.
- **Custom converters can process large files.** `Converter.handle()` receives `{ attachment, input, context, options }`. Use `await input.toFile()` for FFmpeg, `await input.toStream()` for a streaming pipeline, or `await input.toBuffer({ maxBytes })` when a library needs bytes. Return the result through `data` as a file, stream, or buffer. Attachment cleans up paths allocated by `context.createTempFile()` after processing. See [file and stream converters](https://adonis-attachment.jrmc.dev/guide/variants#file-and-stream-converters).
- **Variant concurrency can vary by attachment.** Set `variant.concurrency` to a number or a function of the original attachment to control how many variants one job generates in parallel.
- **Queue integrations are optional.** An in-memory queue is included. With AdonisJS Queue, a `queueName(job, { mimeType })` callback can route video jobs to a dedicated worker. See [background processing](https://adonis-attachment.jrmc.dev/guide/queues).

Existing v5 applications also have a legacy integration for keeping JSON fields. Configuration and APIs have changed: follow the [migration guide](https://adonis-attachment.jrmc.dev/migration/from-v5) before upgrading.

Storage, store and queue accept instances or `(app, context)` factories. Import `store`,
`storage`, and `queue` from the package root. Prefer these helpers for configuration. Call them without options
for defaults or pass options for overrides, for example
`storage.drive({ disk: 's3' })`,
`store.lucid({ tableName: 'media_attachments' })`, and
`queue.memory({ concurrency: 2 })`.
See the [common adapter configuration](https://adonis-attachment.jrmc.dev/guide/configuration#a-common-adapter-pattern).

## Quick start with Lucid

This example uses the Lucid integration to add an avatar to an existing `User` model in an AdonisJS 7 application with Lucid configured. For a setup without Lucid, follow the [custom persistence guide](https://adonis-attachment.jrmc.dev/guide/custom-persistence).

### 1. Install and configure

```sh
node ace add @jrmc/adonis-attachment
```

The configure command registers the provider and Ace commands and creates `config/attachment.ts`. Files are stored locally in `storage/attachments` by default.

Select Lucid explicitly in the generated configuration (replace `store: false`):

```ts
import { defineConfig, store, storage } from '@jrmc/adonis-attachment'

export default defineConfig({
  storage: storage.local(),
  store: store.lucid(),
})
```

### 2. Create the attachment tables

```sh
node ace make:attachments-table
node ace migration:run
```

These tables store file records and their links to your models. No `avatar` column is needed on `users`.

### 3. Add the model relation

Add the following import and property to your existing `User` model:

```ts
// app/models/user.ts
import { attachment, type AttachmentRelation } from '@jrmc/adonis-attachment/lucid'

// Inside the User class
@attachment()
declare avatar: AttachmentRelation
```

### 4. Handle an upload

```ts
// app/controllers/users_controller.ts
import type { HttpContext } from "@adonisjs/core/http";
import { attachmentManager } from "@jrmc/adonis-attachment";
import { urlFor } from "@adonisjs/core/services/url_builder";
import User from "#models/user";

export default class UsersController {
  async updateAvatar({ request, params, response }: HttpContext) {
    const user = await User.findOrFail(params.id);
    const file = request.file("avatar", {
      size: "5mb",
      extnames: ["jpg", "jpeg", "png", "webp"],
    });

    if (!file) return response.badRequest({ message: "Avatar is required" });
    if (!file.isValid) return response.badRequest({ errors: file.errors });

    const draft = await attachmentManager.createFromFile(file);
    user.avatar.set(draft);
    await user.save();

    const link = await user.avatar.get();
    return { url: urlFor("attachments.show", { id: link!.attachmentId }) };
  }
}
```

`set()` stages the attachment. Keep the multipart file available until `user.save()` finishes writing the file and persisting the relation. Uploading again replaces the previous avatar. For stream and URL imports, call `await draft.discard()` if you abandon the draft before saving. See [creating attachments](https://adonis-attachment.jrmc.dev/guide/creating-attachments).

### 5. Register the route and display the avatar

```ts
// start/routes.ts
import router from "@adonisjs/core/services/router";

const UsersController = () => import("#controllers/users_controller");

router.post("/users/:id/avatar", [UsersController, "updateAvatar"]);
router.attachments().as("attachments.show");
```

Submit a `multipart/form-data` request with an `avatar` file to `/users/:id/avatar`, using an existing user's ID. The response contains a URL you can use as an image's `src`.

With a store selected, declare `router.attachments()` in `start/routes.ts` to serve `GET /attachments/:id/:name?` from the configured default disk. No route is registered automatically. This route is public; see [serving files](https://adonis-attachment.jrmc.dev/guide/serving-files) for protected attachments. Add your application's authentication, authorization, and CSRF handling to the upload route.

### Read a stored file

```ts
const link = await user.avatar.get();

if (link) {
  const buffer = await link.attachment.getBuffer(); // or getBytes(): whole file in memory
  const stream = await link.attachment.getStream(); // preferred for large files
}
```

For plain attachment data, use `attachmentService.read(attachment)` or `attachmentService.readStream(attachment)` from the package root. See [reading file contents](https://adonis-attachment.jrmc.dev/guide/lucid#reading-file-contents).

## Go further

- [Creating a store](https://adonis-attachment.jrmc.dev/guide/creating-a-store): build a custom data adapter and its factory.
- [Configuration](https://adonis-attachment.jrmc.dev/guide/configuration): local storage, AdonisJS Drive, and cloud disks.
- [Lucid integration](https://adonis-attachment.jrmc.dev/guide/lucid): collections, ownership, and persistence.
- [Image variants](https://adonis-attachment.jrmc.dev/guide/variants): thumbnails and conversions.
- [Background processing](https://adonis-attachment.jrmc.dev/guide/queues): in-memory processing or AdonisJS Queue workers.

## Migrating from v5

Version 6 introduces breaking changes to configuration and attachment APIs. Follow the [migration guide](https://adonis-attachment.jrmc.dev/migration/from-v5) to choose between keeping existing JSON fields with the legacy integration or migrating them to attachment tables.

## License

MIT
