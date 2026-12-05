import {
  OcrError,
  PROTOCOL_VERSION,
  type HostToWorker,
  type ModelManifest,
  type OcrInput,
  type OcrPage,
  type PageInput,
  type Stage,
  type WorkerToHost,
} from '@browser-ocr/protocol'
import { checkRequirements } from './requirements.ts'
import { isPdf } from './is-pdf.ts'
import type { RasterPage } from './rasterize.ts'

export interface Progress {
  stage: Stage
  text: string
  /** 0..1, or null when the amount of work is unknown */
  fraction: number | null
}

export interface RecognizeHandlers {
  onProgress?: (p: Progress) => void
  /** page mode: how many pages the document has, known before the first one is read */
  onPageCount?: (count: number) => void
  /** a page finished (document mode may report many, in the order the model finishes them) */
  onPage?: (page: OcrPage) => void
  /** streamed markdown for a page still being recognized */
  onDelta?: (pageIndex: number, text: string) => void
}

interface Pending {
  handlers: RecognizeHandlers
  pages: OcrPage[]
  resolve: (r: { pages: OcrPage[]; ms: number }) => void
  reject: (e: Error) => void
}

/**
 * Main-thread handle on one model variant running in its own worker. No shared state: several engines
 * (e.g. the slots of a comparison) can run side by side.
 */
export class OcrEngine {
  private worker?: Worker
  private variantId?: string
  private nextId = 1
  private pending = new Map<number, Pending>()

  readonly manifest: ModelManifest

  constructor(manifest: ModelManifest) {
    this.manifest = manifest
  }

  get loadedVariant() {
    return this.variantId
  }

  /** Checks browser requirements, starts the worker and loads the variant. A no-op when it is already loaded. */
  async load(variantId: string, onProgress?: (p: Progress) => void) {
    if (this.worker && this.variantId === variantId) return
    const check = checkRequirements(this.manifest.requirements)
    if (!check.ok) throw new OcrError('unsupported-browser', check.message)
    if (!this.manifest.variants.some((v) => v.id === variantId))
      throw new OcrError('internal', `${this.manifest.name} has no variant "${variantId}"`)

    this.stop(new OcrError('cancelled', 'Replaced by another variant'))
    this.spawn()
    try {
      await this.request({ type: 'load', protocol: PROTOCOL_VERSION, variantId }, { onProgress })
      this.variantId = variantId
    } catch (err) {
      this.stop(err instanceof Error ? err : new Error(String(err)))
      throw err
    }
  }

  /**
   * Recognizes a file. Document mode sends the file once; page mode rasterizes it here and sends one
   * request per page. Resolves with all pages sorted by index.
   */
  async recognize(file: { name: string; bytes: Uint8Array }, handlers: RecognizeHandlers = {}): Promise<OcrPage[]> {
    const { input } = this.manifest
    if (input.mode === 'document') {
      const kind = isPdf(file.bytes) ? 'pdf' : 'image'
      if (!input.accepts.includes(kind)) throw new OcrError('bad-input', `${this.manifest.name} does not accept ${kind} files`)
      const bytes = file.bytes.slice() // keep the caller's copy: the transferred one is detached
      const { pages } = await this.send({ kind: 'document', name: file.name, bytes }, handlers, [bytes.buffer])
      return sortPages(pages)
    }

    // pdf.js is only needed for page-mode models: keep it out of the main bundle
    const { openSource } = await import('./rasterize.ts')
    const source = await openSource(file.bytes)
    try {
      return await this.recognizeRasters(source.count, (i) => source.render(i, input), handlers)
    } finally {
      source.close()
    }
  }

  /**
   * The page loop of page-mode models, on top of `recognizePage`: `render(i)` supplies page `i` as pixels this
   * engine may keep (they are transferred). A comparison feeds several engines from one shared render here.
   */
  async recognizeRasters(
    count: number,
    render: (index: number) => Promise<RasterPage>,
    handlers: RecognizeHandlers = {},
  ): Promise<OcrPage[]> {
    handlers.onPageCount?.(count)
    const pages: OcrPage[] = []
    for (let i = 0; i < count; i++) {
      const raster = await render(i)
      pages.push(
        await this.recognizePage(i, raster, {
          ...handlers,
          onProgress: (p) =>
            handlers.onProgress?.({
              ...p,
              text: count > 1 ? `Page ${i + 1} of ${count} · ${p.text}` : p.text,
              fraction: p.fraction == null ? (count > 1 ? i / count : null) : (i + p.fraction) / count,
            }),
        }),
      )
    }
    return sortPages(pages)
  }

  /**
   * Recognizes one already-rasterized page (page-mode models). The pixels are transferred to the worker, so
   * pass a copy when the same page also goes to another engine. `image` is filled from the preview, turned
   * back by the model's reported rotation.
   */
  async recognizePage(index: number, raster: RasterPage, handlers: RecognizeHandlers = {}): Promise<OcrPage> {
    const { pixels, width, height, color } = raster
    const input: PageInput = { kind: 'page', index, pixels, width, height, color }
    const { pages } = await this.send(input, handlers, [pixels.buffer])
    const page = pages[0]
    if (!page) throw new OcrError('model', 'The model returned no page')
    if (!page.image) {
      const { rotatePreview } = await import('./rasterize.ts')
      // the content was turned `rotation`° counter-clockwise; turn the preview clockwise to make it upright
      page.image = await rotatePreview(raster.preview, -page.rotation)
    }
    handlers.onPage?.(page)
    return page
  }

  /** Terminates the worker and rejects anything pending with a `cancelled` error. `load` starts a new one. */
  dispose() {
    this.stop(new OcrError('cancelled', 'Cancelled'))
  }

  // ---- internals ---------------------------------------------------------------

  private spawn() {
    const w = this.manifest.createWorker()
    w.onmessage = (e: MessageEvent<WorkerToHost>) => this.onMessage(e.data)
    w.onerror = (e) => {
      e.preventDefault()
      this.stop(new OcrError('internal', e.message || 'The OCR worker crashed'))
    }
    this.worker = w
  }

  private stop(reason: Error) {
    this.worker?.terminate()
    this.worker = undefined
    this.variantId = undefined
    const all = [...this.pending.values()]
    this.pending.clear()
    for (const p of all) p.reject(reason)
  }

  private send(input: OcrInput, handlers: RecognizeHandlers, transfer: Transferable[]) {
    if (!this.worker || !this.variantId) return Promise.reject(new OcrError('internal', 'Load a model variant first'))
    return this.request({ type: 'recognize', input }, handlers, transfer)
  }

  private request(msg: DistributiveOmit<HostToWorker, 'id'>, handlers: RecognizeHandlers, transfer: Transferable[] = []) {
    return new Promise<{ pages: OcrPage[]; ms: number }>((resolve, reject) => {
      const id = this.nextId++
      this.pending.set(id, { handlers, pages: [], resolve, reject })
      this.worker!.postMessage({ ...msg, id } as HostToWorker, transfer)
    })
  }

  private onMessage(m: WorkerToHost) {
    const p = this.pending.get(m.id)
    if (!p) return // stale: its request was cancelled
    switch (m.type) {
      case 'progress':
        return p.handlers.onProgress?.({ stage: m.stage, text: m.text, fraction: m.fraction })
      case 'delta':
        return p.handlers.onDelta?.(m.pageIndex, m.text)
      case 'page':
        p.pages.push(m.page)
        // page mode reports the page itself once the preview is attached
        if (this.manifest.input.mode === 'document') p.handlers.onPage?.(m.page)
        return
      case 'loaded':
        this.pending.delete(m.id)
        return p.resolve({ pages: [], ms: m.ms })
      case 'done':
        this.pending.delete(m.id)
        return p.resolve({ pages: p.pages, ms: m.ms })
      case 'error':
        this.pending.delete(m.id)
        return p.reject(new OcrError(m.code, m.message))
    }
  }
}

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never

const sortPages = (pages: OcrPage[]) => pages.sort((a, b) => a.index - b.index)
