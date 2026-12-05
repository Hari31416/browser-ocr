import init, { LiteParse, OcriaNano } from '@llamaindex/liteparse-wasm'
import { OcrError, type DocumentInput, type OcrAdapter, type OcrPage, type RecognizeContext } from '@browser-ocr/protocol'
import { clearCache, flushCacheWrites, serveOcrWorker, withCacheLock } from '@browser-ocr/runtime/worker'
import { toPage } from './map.ts'
import { PROFILES, isProfile } from './profiles.ts'

// OcriaNano.fromUrl() downloads with the global fetch and checks every file's sha256 itself. Serving the
// Hugging Face files from the Cache API means they are downloaded once and still verified on every load.
const CACHE = 'ocria-nano-1-models-v1'
const HF = 'https://huggingface.co/'

let ocria: OcriaNano | undefined

const adapter: OcrAdapter = {
  async load(variantId, ctx) {
    if (!isProfile(variantId)) throw new OcrError('internal', `Unknown variant "${variantId}"`)
    const { scripts, layout, bytes } = PROFILES[variantId]
    ctx.progress('runtime', 'Starting WebAssembly runtime…')
    // serialized: two workers (a comparison) starting this wasm module at once made one fail with "Response body loading was aborted"
    await withCacheLock(CACHE + '-runtime', () => init())
    ctx.progress('prepare', 'Loading models…')
    const cached = ctx.cachedFetch(CACHE, HF, (done) =>
      ctx.progress(
        'download',
        `Downloading models (first run only) · ${(done / 1e6).toFixed(1)} of ~${(bytes / 1e6).toFixed(1)} MB`,
        Math.min(done / bytes, 0.99),
      ),
    )
    // remember whether the library's own downloads failed, to tell network errors from model errors
    let networkError = false
    self.fetch = async (input, init) => {
      try {
        const res = await cached(input, init)
        if (!res.ok) networkError = true
        return res
      } catch (err) {
        networkError = true
        throw err
      }
    }
    try {
      // one load at a time per cache: a second worker (a comparison) then finds the files complete
      ocria = await withCacheLock(CACHE, async () => {
        const loaded = await OcriaNano.fromUrl({ scripts, layout })
        await flushCacheWrites()
        return loaded
      })
    } catch (err) {
      // a corrupt cached file would fail verification forever: drop the cache so the next try re-downloads
      await withCacheLock(CACHE, () => clearCache(CACHE))
      throw new OcrError(networkError ? 'download-failed' : 'model', err instanceof Error ? err.message : String(err))
    }
  },

  async *recognizeDocument(input: DocumentInput, ctx: RecognizeContext): AsyncIterable<OcrPage> {
    if (!ocria) throw new OcrError('internal', 'Models are not loaded')

    // cheap text-layer check: tells us how many pages will actually be OCR'd, for the progress bar
    ctx.progress('inspect', 'Inspecting document…')
    const needsOcr = new Map<number, boolean>()
    try {
      const probe = new LiteParse({ ocrEnabled: false, quiet: true })
      for (const p of await probe.isComplex(input.bytes.slice())) needsOcr.set(p.pageNumber, p.needsOcr)
      probe.free()
    } catch {
      // pageNumber is 1-based like ParsedPage.pageNum (verified); progress stays indeterminate and every page is reported as OCR'd
    }
    const ocrTotal = [...needsOcr.values()].filter(Boolean).length

    let ocrDone = 0
    const report = () => {
      if (!ocrTotal) return ctx.progress('recognize', 'Extracting text…')
      if (ocrDone >= ocrTotal) return ctx.progress('postprocess', 'Analyzing layout and tables…')
      ctx.progress('recognize', `Reading page ${ocrDone + 1} of ${ocrTotal}`, ocrDone / ocrTotal)
    }
    report()

    const parser = LiteParse.withOcriaNano(
      {
        ocrEnabled: true,
        outputFormat: 'markdown',
        extractBlocks: true,
        extractScreenshots: true,
        imageMode: 'embed',
        extractImages: true,
        quiet: true,
        onOcrPage: () => {
          ocrDone++
          report()
        },
      },
      ocria,
    )
    let res
    try {
      res = await parser.parse(input.bytes)
    } finally {
      parser.free()
    }

    const shots = new Map(res.screenshots.map((s) => [s.pageNum, s]))
    for (const p of res.pages) yield toPage(p, shots.get(p.pageNum), res.images, needsOcr.get(p.pageNum))
  },
}

serveOcrWorker(adapter)
