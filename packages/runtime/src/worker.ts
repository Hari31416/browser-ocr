// Worker-side entry (`@browser-ocr/runtime/worker`): kept apart so main-thread bundles don't pull it in.
export { serveOcrWorker } from './worker-host.ts'
export { cachedFetch, clearCache, fetchAssets, flushCacheWrites, withCacheLock } from './assets.ts'
export { OcrError } from '@browser-ocr/protocol'
