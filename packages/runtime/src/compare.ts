import { OcrError, type OcrPage } from '@browser-ocr/protocol'
import type { OcrEngine, RecognizeHandlers } from './engine.ts'
import type { PageSpec, RasterPage, Source } from './rasterize.ts'

export interface Slot {
  engine: OcrEngine
  variantId: string
}

/** Per-slot events: the usual recognize handlers plus the slot's life cycle. */
export interface SlotHandlers extends RecognizeHandlers {
  /** the variant is loaded and recognition starts */
  onLoaded?: () => void
  /** all pages are in; `ms` is the recognition time without loading */
  onFinish?: (pages: OcrPage[], ms: number) => void
  /** this slot failed or was cancelled; the others carry on */
  onError?: (error: OcrError) => void
}

type File = { name: string; bytes: Uint8Array }

const specKey = (s: PageSpec) => `${s.pdfDpi}/${s.maxPixels}/${s.maxSide ?? ''}/${s.color}`

const asOcrError = (err: unknown) =>
  err instanceof OcrError ? err : new OcrError('internal', err instanceof Error ? err.message : String(err))

/**
 * Runs one document through several engines in parallel (one per slot). The file is opened once when any slot
 * is page-mode, and each page is rendered once per distinct page spec: slots with equal limits share a render,
 * each getting its own copy of the pixels. A slot that fails or is cancelled doesn't stop the others.
 */
export class Comparison {
  private slots: Slot[]
  private live: boolean[]
  private source?: Promise<Source>
  /** shared renders by spec and page, dropped once every live slot with that spec has taken its copy */
  private renders = new Map<string, { raster: Promise<RasterPage>; taken: number }>()

  constructor(slots: Slot[]) {
    this.slots = slots
    this.live = slots.map(() => true)
  }

  /** Resolves when every slot has finished, failed or been cancelled. */
  async run(file: File, handlers: (slot: number) => SlotHandlers): Promise<void> {
    await Promise.all(
      this.slots.map(async (slot, i) => {
        const h = handlers(i)
        try {
          await slot.engine.load(slot.variantId, h.onProgress)
          h.onLoaded?.()
          const t0 = performance.now()
          const pages = await this.recognize(slot.engine, file, h)
          h.onFinish?.(pages, performance.now() - t0)
        } catch (err) {
          h.onError?.(asOcrError(err))
        } finally {
          this.live[i] = false
          this.sweep()
        }
      }),
    )
    await this.closeSource()
  }

  /** Cancels everything: terminates every worker, so each pending slot reports `cancelled`. */
  dispose() {
    for (const s of this.slots) s.engine.dispose()
  }

  private async recognize(engine: OcrEngine, file: File, h: SlotHandlers) {
    const { input } = engine.manifest
    if (input.mode === 'document') return engine.recognize(file, h)
    const source = await this.open(file)
    const key = specKey(input)
    return engine.recognizeRasters(source.count, (page) => this.take(source, key, input, page), h)
  }

  private open(file: File) {
    this.source ??= import('./rasterize.ts').then(({ openSource }) => openSource(file.bytes))
    return this.source
  }

  /** This slot's own copy of page `page` rendered at `spec`; the render itself is shared. */
  private async take(source: Source, key: string, spec: PageSpec, page: number) {
    const id = `${key}#${page}`
    let entry = this.renders.get(id)
    if (!entry) {
      entry = { raster: source.render(page, spec), taken: 0 }
      this.renders.set(id, entry)
    }
    const raster = await entry.raster
    entry.taken++
    this.sweep()
    return { ...raster, pixels: raster.pixels.slice() }
  }

  /** Forgets renders that no live slot still needs. */
  private sweep() {
    const wanting = (key: string) =>
      this.slots.filter((s, i) => {
        const { input } = s.engine.manifest
        return this.live[i] && input.mode === 'page' && specKey(input) === key
      }).length
    for (const [id, entry] of this.renders) if (entry.taken >= wanting(id.slice(0, id.lastIndexOf('#')))) this.renders.delete(id)
  }

  private async closeSource() {
    const source = await this.source?.catch(() => undefined)
    source?.close()
    this.source = undefined
    this.renders.clear()
  }
}
