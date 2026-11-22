/**
 * @jrmc/adonis-attachment
 *
 * @license MIT
 * @copyright Jeremy Chaufourier <jeremy@chaufourier.fr>
 */

export {
  AttachmentFactory,
  AttachmentDraft,
  isAttachmentDraft,
  toPersistedAttachment,
  type Attachment,
  type AttachmentDraftPersistence,
  type AttachmentFactoryOptions,
  type AttachmentPersistRequest,
  type CreateAttachmentInput,
} from './attachment.js'
export {
  resolveAttachmentPersistenceOptions,
  type AttachmentFolder,
  type AttachmentPersistenceContext,
  type AttachmentPersistenceOptions,
  type AttachmentRename,
  type ResolvedAttachmentPersistenceOptions,
} from './attachment_options.js'
export {
  joinVariantFolders,
  resolveVariantFolder,
  type VariantFolder,
  type VariantPathContext,
  type VariantPathOptions,
} from '../variants/variant_path.js'
export {
  AttachmentService,
  DeferredMetadataNotConfiguredError,
  type AttachmentMetadataMode,
  type AttachmentServiceOptions,
} from './attachment_service.js'
export { type AttachmentMetadataPersister } from './attachment_metadata_persister.js'
export {
  AttachmentLifecycleService,
  AttachmentFileCleanupError,
  type AttachmentFileService,
} from './attachment_lifecycle_service.js'
export {
  type AttachmentOwner,
  type AttachmentRecord,
  type AttachmentEntry,
  type AttachmentPersistence,
  type AttachmentCollectionPersistence,
  type AttachmentLinkPersistence,
  type AttachmentTransaction,
} from './attachment_persistence.js'
export {
  type AttachmentBinaryConfig,
  type AttachmentBinariesConfig,
} from '../media/binary_config.js'
export {
  emitAttachmentEvent,
  toAttachmentEventFailure,
  type AttachmentEventContext,
  type AttachmentEventEmitter,
  type AttachmentEventFailure,
  type AttachmentEventName,
  type AttachmentEventPayload,
} from '../events/attachment_events.js'
export {
  AttachmentError,
  AttachmentConfigurationError,
  AttachmentProcessorNotConfiguredError,
  AttachmentSourceError,
  MissingOptionalDependencyError,
  type AttachmentErrorOptions,
} from '../errors.js'
export {
  default as Converter,
  type ConverterAttributes,
  type ConverterOptions,
  type BlurhashComponent,
  type BlurhashOptions,
} from '../converters/converter.js'
export {
  default as AutodetectConverter,
  type AutodetectConverterOptions,
} from '../converters/autodetect_converter.js'
export {
  ConfiguredVariantConverterRegistry,
  InvalidConverterModuleError,
  type ConverterConfig,
  type ConverterConfigMap,
  type ConverterConstructor,
  type ConverterModule,
  type VariantConverterRegistry,
} from '../converters/configured_variant_converter_registry.js'
export {
  MediaMetadataService,
  type AttachmentMetadata,
  type MediaMetadataExtractor,
  type MediaMetadataInput,
} from '../media/media_metadata.js'
export {
  AttachmentJobProcessor,
  AttachmentNotFoundError,
  DeferredMetadataProcessorNotConfiguredError,
  type DeferredAttachmentMetadataProcessor,
  type AttachmentJobProcessorOptions,
  type VariantGenerationRequest,
  type VariantGenerator,
  type VariantGeneratorFactory,
} from './attachment_job_processor.js'
export { type AttachmentRepository } from './attachment_repository.js'
export {
  AttachmentRepositoryRegistry,
  resolveAttachment,
  type AttachmentReferenceRepository,
} from './attachment_repository.js'
export {
  parseAttachmentReference,
  withAttachmentReference,
  type AttachmentReference,
} from './attachment_reference.js'
export {
  type AttachmentJob,
  type AttachmentJobHandler,
  type AttachmentQueue,
  type GenerateVariantsJob,
  type VariantGenerationMode,
} from './queue.js'
export {
  type AttachmentStorage,
  type AttachmentSignedUrlOptions,
  type StorageLocation,
  type WriteAttachmentInput,
  type WriteAttachmentStreamInput,
} from './storage.js'

export type { AttachmentStore, AttachmentStoreContext, AttachmentStoreFactory, AttachmentStoreConfig } from './attachment_store.js'

export type { AttachmentAdapterContext, AttachmentAdapterFactory, AttachmentAdapterConfig } from './attachment_adapter.js'
export type { AttachmentStorageContext, AttachmentStorageFactory, AttachmentStorageConfig } from './storage.js'
export type {
  AttachmentQueueContext,
  AttachmentQueueDispatchContext,
  AttachmentQueueFactory,
  AttachmentQueueAdapterConfig,
} from './queue.js'
