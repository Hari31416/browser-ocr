import {
  OcrError,
  PROTOCOL_VERSION,
  type ErrorCode,
  type HostToWorker,
  type OcrAdapter,
  type OcrPage,
  type RecognizeContext,
  type WorkerContext,
  type WorkerToHost,
} from '@browser-ocr/protocol'
import { cachedFetch, fetchAssets } from './assets.ts'

// The runtime is compiled with the DOM lib; in a worker `self` only has this much.
const scope = self as unknown as {
  postMessage(message: unknown): void
  onmessage: ((e: MessageEvent<HostToWorker>) => void) | null
}

/**
 * The message loop of an OCR worker: turns an `OcrAdapter` into the protocol's request/reply messages.
 * Requests are handled one at a time, in arrival order.
 */
export function serveOcrWorker(adapter: OcrAdapter) {
  const post = (msg: WorkerToHost) => scope.postMessage(msg)
  let loaded = false

  const context = (id: number): RecognizeContext => ({
    progress: (stage, text, fraction = null) => post({ type: 'progress', id, stage, text, fraction }),
    fetchAssets: (cacheName, assets) =>
      fetchAssets(cacheName, assets, (stage, text, fraction) => post({ type: 'progress', id, stage, text, fraction })),
    cachedFetch,
    delta: (pageIndex, text) => post({ type: 'delta', id, pageIndex, text }),
  })

  async function* pages(msg: Extract<HostToWorker, { type: 'recognize' }>, ctx: RecognizeContext): AsyncIterable<OcrPage> {
    const { input } = msg
    if (input.kind === 'document') {
      if (!adapter.recognizeDocument) throw new OcrError('bad-input', 'This model does not accept whole documents')
      yield* adapter.recognizeDocument(input, ctx)
    } else {
      if (!adapter.recognizePage) throw new OcrError('bad-input', 'This model does not accept page images')
      yield await adapter.recognizePage(input, ctx)
    }
  }

  async function handle(msg: HostToWorker) {
    const { id } = msg
    try {
      if (msg.type === 'load') {
        if (msg.protocol !== PROTOCOL_VERSION)
          throw new OcrError(
            'protocol-mismatch',
            `Worker speaks protocol ${PROTOCOL_VERSION}, host sent ${msg.protocol}`,
          )
        const t0 = performance.now()
        const ctx: WorkerContext = context(id)
        await adapter.load(msg.variantId, ctx)
        loaded = true
        post({
          type: 'loaded',
          id,
          protocol: PROTOCOL_VERSION,
          variantId: msg.variantId,
          ms: performance.now() - t0,
        })
      } else if (msg.type === 'recognize') {
        if (!loaded) throw new OcrError('internal', 'recognize was sent before load finished')
        const t0 = performance.now()
        for await (const page of pages(msg, context(id))) post({ type: 'page', id, page })
        post({ type: 'done', id, ms: performance.now() - t0 })
      }
    } catch (err) {
      console.error(err)
      const code: ErrorCode = err instanceof OcrError ? err.code : 'internal'
      post({ type: 'error', id, code, message: err instanceof Error ? err.message : String(err) })
    }
  }

  let queue: Promise<void> = Promise.resolve()
  scope.onmessage = (e) => {
    queue = queue.then(() => handle(e.data))
  }
}
