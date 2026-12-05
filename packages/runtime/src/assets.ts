import { OcrError, type AssetSpec, type Stage } from '@browser-ocr/protocol'

/** Worker-side only: model downloads through the Cache API. */

type Progress = (stage: Stage, text: string, fraction: number | null) => void

// captured at import time, before an adapter replaces `self.fetch` with a cached one
const nativeFetch = globalThis.fetch.bind(globalThis)
const hasCaches = () => typeof caches !== 'undefined'

async function sha256(data: Uint8Array) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource))
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const mb = (n: number) => (n / 1e6).toFixed(n < 1e7 ? 1 : 0)

async function fetchAsset(
  cache: Cache | undefined,
  spec: AssetSpec,
  onBytes: (n: number) => void,
  onFresh: () => void,
): Promise<Uint8Array> {
  const hit = await cache?.match(spec.url)
  if (hit) {
    const data = new Uint8Array(await hit.arrayBuffer())
    if (data.length === spec.size && (await sha256(data)) === spec.sha256) {
      onBytes(data.length)
      return data
    }
    await cache?.delete(spec.url) // damaged entry: fetch again
  }
  onFresh() // not in the cache: this is a real download
  let res: Response
  try {
    res = await nativeFetch(spec.url)
  } catch (err) {
    throw new OcrError('download-failed', `Could not download ${spec.name} (${err instanceof Error ? err.message : err})`)
  }
  if (!res.ok || !res.body) throw new OcrError('download-failed', `Could not download ${spec.name} (HTTP ${res.status})`)
  const data = new Uint8Array(spec.size)
  let n = 0
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (n + value.length > spec.size) throw new OcrError('integrity', `${spec.name} is larger than expected`)
    data.set(value, n)
    n += value.length
    onBytes(value.length)
  }
  if (n !== spec.size || (await sha256(data)) !== spec.sha256)
    throw new OcrError('integrity', `${spec.name} failed its integrity check`)
  await cache?.put(spec.url, new Response(data, { headers: { 'content-type': 'application/octet-stream' } }))
  return data
}

/**
 * Downloads pinned files (4 at a time) through the Cache API. Cached copies are verified on every load and
 * re-downloaded when damaged. Reports `cache` progress while everything comes from the cache and `download`
 * progress as soon as one file has to be fetched.
 */
export function fetchAssets(
  cacheName: string,
  assets: AssetSpec[],
  progress: Progress,
): Promise<Map<string, Uint8Array>> {
  return withCacheLock(cacheName, () => fetchLocked(cacheName, assets, progress))
}

async function fetchLocked(cacheName: string, assets: AssetSpec[], progress: Progress) {
  const cache = hasCaches() ? await caches.open(cacheName) : undefined
  const total = assets.reduce((s, a) => s + a.size, 0)
  let loaded = 0
  let anyFresh = false
  const report = () =>
    anyFresh
      ? progress(
          'download',
          `Downloading models (first run only) · ${mb(loaded)} of ${mb(total)} MB`,
          Math.min(loaded / total, 0.99),
        )
      : progress('cache', 'Loading models from the browser cache…', Math.min(loaded / total, 0.99))

  const out = new Map<string, Uint8Array>()
  const queue = [...assets]
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      for (let spec = queue.shift(); spec; spec = queue.shift()) {
        out.set(
          spec.name,
          await fetchAsset(
            cache,
            spec,
            (n) => {
              loaded += n
              report()
            },
            () => (anyFresh = true),
          ),
        )
      }
    }),
  )
  return out
}

/**
 * Runs `fn` while holding a cross-worker lock on a cache, so two workers of the same model (a comparison of two
 * variants) don't read entries the other is still writing, or clear a cache the other is filling.
 */
export function withCacheLock<T>(cacheName: string, fn: () => Promise<T>): Promise<T> {
  return typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request(`browser-ocr:${cacheName}`, fn)
    : fn()
}

// ---- for libraries that download their own files ---------------------------------

const pendingWrites: Promise<unknown>[] = []

/**
 * A `fetch` that serves GETs whose URL starts with `urlPrefix` from the Cache API; misses are downloaded, tee'd
 * into the cache (stored only if the whole body arrives) and counted. Everything else goes to the network.
 * The adapter assigns it to `self.fetch` when its library uses the global fetch.
 */
export function cachedFetch(cacheName: string, urlPrefix: string, onBytes?: (total: number) => void): typeof fetch {
  let downloaded = 0
  return async (input, init) => {
    const req = new Request(input, init)
    if (req.method !== 'GET' || !req.url.startsWith(urlPrefix) || !hasCaches()) return nativeFetch(req)

    const cache = await caches.open(cacheName)
    const hit = await cache.match(req.url)
    if (hit) return hit

    const res = await nativeFetch(req)
    if (!res.ok || !res.body) return res
    const [toCache, toCaller] = res.body.tee()
    pendingWrites.push(
      cache.put(req.url, new Response(toCache, { status: 200, headers: res.headers })).catch(() => undefined),
    )
    const counter = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctrl) {
        downloaded += chunk.byteLength
        onBytes?.(downloaded)
        ctrl.enqueue(chunk)
      },
    })
    return new Response(toCaller.pipeThrough(counter), { status: res.status, headers: res.headers })
  }
}

/** Resolves when every cache write started by `cachedFetch` has finished. */
export async function flushCacheWrites() {
  await Promise.all(pendingWrites.splice(0))
}

/** Drops a cache, e.g. after a load failed because a cached file is corrupt. */
export async function clearCache(cacheName: string) {
  if (hasCaches()) await caches.delete(cacheName)
}
