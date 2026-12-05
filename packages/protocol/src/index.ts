/**
 * Browser OCR protocol.
 *
 * Three layers, each usable without the others' internals:
 *   1. ModelManifest  – static description of a model, loaded on the main thread (no heavy imports).
 *   2. Worker messages – the only thing that crosses the main thread / worker boundary.
 *   3. OcrAdapter      – what a model implements inside its worker; `serveOcrWorker(adapter)` turns it into (2).
 *
 * Every model returns the same normalized result (OcrPage), so the UI never branches on the model.
 */

export const PROTOCOL_VERSION = 1

// ============================================================================
// Geometry
// ============================================================================

/** [x0, y0, x1, y1], origin top-left, in the page's `unit`. */
export type BBox = [x0: number, y0: number, x1: number, y1: number]

/** `px`: pixels of the upright page image. `pt`: PDF points (72 dpi). */
export type Unit = 'px' | 'pt'

// ============================================================================
// Results (normalized across models)
// ============================================================================

/** Canonical block kinds. Adapters map their native labels onto these and keep the original in `label`. */
export type BlockKind =
  | 'text'
  | 'heading'
  | 'list'
  | 'table'
  | 'figure'
  | 'caption'
  | 'footnote'
  | 'formula'
  | 'code'
  | 'page-header'
  | 'page-footer'
  | 'toc'
  | 'form'
  | 'rule'
  | 'other'

export interface OcrLine {
  bbox: BBox
  text: string
  /** 0..1 when the model reports it */
  confidence?: number
}

export interface OcrTable {
  header?: string[]
  rows: string[][]
}

export interface OcrBlock {
  kind: BlockKind
  /** the model's own label, e.g. `Section-Header` or `list_item` */
  label: string
  bbox?: BBox
  text?: string
  /** indices into `OcrPage.lines` */
  lineIndices?: number[]
  table?: OcrTable
  latex?: string
}

export interface OcrPage {
  /** 0-based page index within the document */
  index: number
  /** size of the upright page that every box refers to */
  width: number
  height: number
  unit: Unit
  /**
   * How far the input's content appears turned counter-clockwise (0, 90, 180, 270). Making it upright means
   * turning it clockwise by this much. Boxes are on the upright page; the host turns its preview to match.
   */
  rotation: number
  /** `ocr` when recognized, `text-layer` when taken from a digital PDF */
  source: 'ocr' | 'text-layer'
  markdown: string
  lines: OcrLine[]
  blocks: OcrBlock[]
  /** Upright page preview. Document-mode adapters supply it; for page-mode models the host fills it in. */
  image?: Blob
  /** Embedded images, keyed by the target the markdown uses (`![](img_p1_1.jpg)`) */
  assets: Record<string, Blob>
  timingsMs?: Record<string, number>
  /** Model-native page result, shown as-is in the JSON view. Must be structured-cloneable. */
  raw?: unknown
}

// ============================================================================
// Model manifest (main thread)
// ============================================================================

export type Capability =
  | 'printed'
  | 'handwriting'
  | 'tables'
  | 'layout'
  | 'reading-order'
  | 'math'
  | 'figures'
  | 'multilingual'
  | 'pdf-text-layer'
  /** sends `delta` messages while a page is being recognized (token-by-token models) */
  | 'streaming'

/** Browser features a model cannot run without. The host checks these before spawning the worker. */
export type Requirement = 'wasm-jspi' | 'webgpu' | 'cross-origin-isolated'

/**
 * How the host feeds the model.
 * - `document`: the worker gets the original file bytes and handles PDFs itself (text layer, screenshots).
 * - `page`: the host opens the file, rasterizes each page and sends pixels, one request per page.
 */
export type InputSpec =
  | { mode: 'document'; accepts: ('pdf' | 'image')[] }
  | {
      mode: 'page'
      color: 'gray' | 'rgba'
      /** resolution PDFs are rendered at */
      pdfDpi: number
      /** cap on width * height for one rendered page */
      maxPixels: number
      /** cap on the longer side, for vision models with a fixed input size */
      maxSide?: number
    }

export interface ModelVariant {
  id: string
  /** e.g. `Latin text only` */
  label: string
  /** one line on what this variant adds */
  hint: string
  /** total first-run download; the UI formats it */
  downloadBytes: number
  capabilities: Capability[]
  default?: boolean
}

export interface ModelManifest {
  /** stable, URL-safe: `indra-ocr`, `ocria-nano-1` */
  id: string
  name: string
  description: string
  links: { label: string; url: string }[]
  license: { name: string; url: string; note?: string }
  requirements: Requirement[]
  input: InputSpec
  variants: ModelVariant[]
  /** Lazy, so a model's runtime is bundled into its own worker chunk and only fetched when chosen. */
  createWorker: () => Worker
}

// ============================================================================
// Worker messages
// ============================================================================

export interface DocumentInput {
  kind: 'document'
  name: string
  bytes: Uint8Array
}

export interface PageInput {
  kind: 'page'
  /** 0-based page index within the document */
  index: number
  /** row-major; 1 byte per pixel for `gray`, 4 for `rgba` (matches the manifest's InputSpec) */
  pixels: Uint8Array
  width: number
  height: number
  color: 'gray' | 'rgba'
}

export type OcrInput = DocumentInput | PageInput

export type Stage = 'runtime' | 'download' | 'cache' | 'prepare' | 'inspect' | 'recognize' | 'postprocess'

export type ErrorCode =
  | 'unsupported-browser'
  | 'download-failed'
  | 'integrity'
  | 'bad-input'
  | 'protocol-mismatch'
  | 'model'
  | 'internal'
  /** host-side only (never sent by a worker): the engine was disposed while a request was pending */
  | 'cancelled'

/**
 * Host → worker. Each request carries an `id`; the worker answers it with any number of
 * `progress` / `page` / `delta` messages and then exactly one terminal `loaded`, `done` or `error`.
 * Requests are handled one at a time. There is no cancel message: the host cancels by terminating
 * the worker, since single-threaded WebAssembly cannot be interrupted mid-call.
 */
export type HostToWorker =
  | { type: 'load'; id: number; protocol: typeof PROTOCOL_VERSION; variantId: string }
  | { type: 'recognize'; id: number; input: OcrInput }

export type WorkerToHost =
  /** `fraction` is 0..1, or null when the amount of work is unknown */
  | { type: 'progress'; id: number; stage: Stage; text: string; fraction: number | null }
  /** terminal for `load` */
  | { type: 'loaded'; id: number; protocol: typeof PROTOCOL_VERSION; variantId: string; ms: number }
  /** a finished page; document mode may send many, page mode sends exactly one */
  | { type: 'page'; id: number; page: OcrPage }
  /** streamed markdown for a page still in progress (token-by-token models) */
  | { type: 'delta'; id: number; pageIndex: number; text: string }
  /** terminal for `recognize` */
  | { type: 'done'; id: number; ms: number }
  | { type: 'error'; id: number; code: ErrorCode; message: string }

// ============================================================================
// Adapter (inside the worker)
// ============================================================================

/** A model file pinned by size and hash. */
export interface AssetSpec {
  /** key in the returned map, e.g. `det.onnx` */
  name: string
  url: string
  size: number
  sha256: string
}

export interface WorkerContext {
  progress(stage: Stage, text: string, fraction?: number | null): void
  /**
   * Downloads pinned files through the Cache API: verified on every load, re-downloaded when damaged,
   * reports `download` / `cache` progress itself.
   */
  fetchAssets(cacheName: string, assets: AssetSpec[]): Promise<Map<string, Uint8Array>>
  /**
   * A `fetch` that serves GETs under `urlPrefix` from the Cache API and counts downloaded bytes,
   * for libraries that download their own models (they keep doing their own verification).
   */
  cachedFetch(cacheName: string, urlPrefix: string, onBytes?: (total: number) => void): typeof fetch
}

export interface RecognizeContext extends WorkerContext {
  /** stream markdown text for a page still being recognized */
  delta(pageIndex: number, text: string): void
}

/** Thrown by adapters to pick the error code the host sees; anything else becomes `internal`. */
export class OcrError extends Error {
  readonly code: ErrorCode

  // explicit field instead of a parameter property: the toolchain uses `erasableSyntaxOnly`
  constructor(code: ErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

/**
 * What a model implements. Implement the method matching the manifest's `input.mode`:
 * `recognizeDocument` for `document`, `recognizePage` for `page`.
 */
export interface OcrAdapter {
  /** Start the runtime and load one variant's models. Called again only after the worker is replaced. */
  load(variantId: string, ctx: WorkerContext): Promise<void>
  /** Yield pages as they finish, so long documents show progress in the UI. */
  recognizeDocument?(input: DocumentInput, ctx: RecognizeContext): AsyncIterable<OcrPage>
  recognizePage?(input: PageInput, ctx: RecognizeContext): Promise<OcrPage>
}
