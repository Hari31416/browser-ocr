import { PSM, createWorker, type LoggerMessage, type Worker as TessWorker } from 'tesseract.js'
import coreSimdUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'
import corePlainUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import workerUrl from 'tesseract.js/dist/worker.min.js?url'
import { OcrError, type OcrAdapter, type PageInput, type Stage, type WorkerContext } from '@browser-ocr/protocol'
import { serveOcrWorker, withCacheLock } from '@browser-ocr/runtime/worker'
import { toPage, type TessPage } from './map.ts'
import { LANG, cachePath, isProfile, langPath, type Profile } from './profiles.ts'

// tesseract.js starts its own worker from inside this one (a nested worker). Its worker script and core are
// bundled with the app instead of fetched from jsDelivr; only the traineddata comes from the tessdata repos,
// and tesseract.js keeps that in its own IndexedDB cache (so there is no second copy of it here).
const absolute = (url: string) => new URL(url, self.location.href).href

/** WebAssembly SIMD support, as in wasm-feature-detect (tesseract.js picks its core the same way). */
const hasSimd = () =>
  WebAssembly.validate(
    new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]),
  )

let tess: TessWorker | undefined
/** where tesseract's status messages go right now: the load, then each recognize */
let report: (m: LoggerMessage) => void = () => {}

const stageOf = (status: string): Stage =>
  status.includes('core') ? 'runtime'
  : status.includes('traineddata') ? (status.includes('cache') ? 'cache' : 'download')
  : status.startsWith('recognizing') ? 'recognize'
  : 'prepare'

const progressTo = (ctx: WorkerContext) => (m: LoggerMessage) => {
  const stage = stageOf(m.status)
  const text =
    stage === 'download' ? 'Downloading the English model (first run only)…'
    : stage === 'cache' ? 'Loading the English model from the browser cache…'
    : stage === 'runtime' ? 'Loading the Tesseract engine…'
    : stage === 'recognize' ? 'Reading page…'
    : 'Starting Tesseract…'
  ctx.progress(stage, text, m.progress)
}

// tesseract.js 7 settles a failed language load or init only through its error handler, never the
// createWorker promise, so the handler's error is raced against it.
function start(profile: Profile) {
  let fail: (err: unknown) => void = () => {}
  const failed = new Promise<never>((_, reject) => (fail = reject))
  const created = createWorker(
    LANG,
    1, // LSTM only
    {
      workerPath: absolute(workerUrl),
      workerBlobURL: false,
      corePath: absolute(hasSimd() ? coreSimdUrl : corePlainUrl),
      langPath: langPath(profile),
      cachePath: cachePath(profile),
      gzip: false,
      logger: (m) => report(m),
      errorHandler: (err) => fail(err),
    },
    {},
  )
  return Promise.race([created, failed]).then(async (w) => {
    // tesseract.js defaults to PSM 6 (one uniform block), which drops tables and merges headings into the body
    // debug_file: keeps Tesseract's diagnostics ("Estimating resolution as …") out of the console as errors
    await w.setParameters({ tessedit_pageseg_mode: PSM.AUTO, debug_file: '/dev/null' })
    return w
  })
}

const adapter: OcrAdapter = {
  async load(variantId, ctx) {
    if (!isProfile(variantId)) throw new OcrError('internal', `Unknown variant "${variantId}"`)
    report = progressTo(ctx)
    ctx.progress('runtime', 'Starting Tesseract…')
    try {
      // one load at a time per model set: a second worker (a comparison) then finds the traineddata cached
      tess = await withCacheLock(cachePath(variantId), () => start(variantId))
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      throw new OcrError(/network error|fetch/i.test(message) ? 'download-failed' : 'model', message)
    }
  },

  async recognizePage(input: PageInput, ctx) {
    if (!tess) throw new OcrError('internal', 'Models are not loaded')
    if (input.color !== 'gray') throw new OcrError('bad-input', 'Tesseract expects grayscale pages')
    report = progressTo(ctx)
    ctx.progress('recognize', 'Reading page…')

    const canvas = new OffscreenCanvas(input.width, input.height)
    const g = canvas.getContext('2d')!
    const rgba = new Uint32Array(input.width * input.height)
    for (let i = 0; i < rgba.length; i++) rgba[i] = 0xff000000 | (input.pixels[i] * 0x010101) // little-endian ABGR
    g.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer), input.width, input.height), 0, 0)

    const t0 = performance.now()
    const { data } = await tess.recognize(canvas, {}, { text: false, blocks: true })
    return toPage(input.index, input.width, input.height, data as unknown as TessPage, performance.now() - t0)
  },
}

serveOcrWorker(adapter)
