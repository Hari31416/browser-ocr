# Browser OCR protocol (v1)

The types live in [`packages/protocol/src/index.ts`](../packages/protocol/src/index.ts). This page explains how the
pieces fit, how the existing demos map onto them, and how the monorepo is laid out.

## Goal

Adding an OCR model means adding one package under `models/` and one line in the app's registry. The UI, file
handling, page rendering, model caching, progress, result views and side-by-side comparison stay shared and never
branch on the model.

## Layers

```text
main thread                                   worker (one per loaded model variant)
───────────                                   ──────────────────────────────────────
registry: ModelManifest[]
   │  user picks model + variant (one per comparison slot)
OcrEngine ── check requirements
   │      ── createWorker()  ───────────────► serveOcrWorker(adapter)
   │      ── { load }        ───────────────►   adapter.load(variantId, ctx)
   │      ◄─ progress* , loaded
   │
   │  document mode: send the file once
   │      ── { recognize, document } ───────►   adapter.recognizeDocument() yields pages
   │  page mode: rasterize each page (pdf.js / canvas), send one request per page
   │      ── { recognize, page } ───────────►   adapter.recognizePage()
   │      ◄─ progress* , delta* , page* , done | error
   ▼
UI renders OcrPage[] (Rendered / Markdown / JSON, overlays for lines and blocks)
```

1. **ModelManifest**: static metadata: name, links, license, browser requirements, input mode, variants with download
   size and capabilities, and a lazy `createWorker()`. Cheap to import, so the model picker can list every model
   without loading any runtime.
2. **Worker messages**: the only contract across the thread boundary. Each request has an `id`; the reply is any
   number of `progress` / `page` / `delta` messages and then exactly one terminal message (`loaded`, `done` or
   `error`). One request at a time per worker.
3. **OcrAdapter**: what a model implements in its worker. It never touches `postMessage`; it gets a context with
   `progress`, `fetchAssets` (Cache API + sha256), `cachedFetch` (for libraries that download their own files) and
   `delta`.

## Rules

- **Coordinates.** Boxes are `[x0, y0, x1, y1]` with the origin top-left, on the *upright* page, in the page's
  `unit` (`px` or `pt`). The viewer draws in percentages of `width`/`height`, so either unit works.
- **Rotation.** `rotation` is how far the input's content appears turned counter-clockwise (Indra's `Page.rotation`); the upright page is the input turned clockwise by that much. Page-mode models report
  it and the host rotates its own preview to match; document-mode models return an already upright `image`.
- **Block kinds.** Adapters map native labels onto `BlockKind` and keep the native one in `label`. Colours and the
  legend key off `kind`; tooltips show `label`.
- **Raw output.** `raw` carries the model-native page for the JSON tab, so nothing a model reports is lost.
- **Cancel = terminate.** Single-threaded WebAssembly can't be interrupted, so cancelling a run or switching variant
  terminates the worker and a new one is created on the next `load`.
- **Versioning.** `load` and `loaded` carry `PROTOCOL_VERSION`; a mismatch is a `protocol-mismatch` error. Bump it for
  any breaking change to the messages or `OcrPage`.
- **Errors.** Adapters throw `OcrError(code, message)` for known failures (missing JSPI → `unsupported-browser`,
  failed hash → `integrity`). Anything else surfaces as `internal`.

## Streaming vision models (supported, added later)

Token-by-token models (Florence-2, small VLMs through transformers.js) fit without protocol changes:

- manifest: `requirements: ['webgpu']`, `input: { mode: 'page', color: 'rgba', maxSide: … }`, variant capability
  `streaming`;
- adapter: `recognizePage` calls `ctx.delta(index, text)` for each decoded chunk, then returns the final `OcrPage`.
  `lines` and `blocks` may be empty when the model only produces text;
- host: accumulates `delta` text per page and shows it live; the final `page` message replaces it.

## Comparison mode

Each comparison slot is its own `OcrEngine` (model + variant + worker), so two models run in parallel with no
worker-level change. The host side:

- opens and, for page-mode slots, rasterizes the document **once**; each page's pixels are copied to every page-mode
  slot (transferred to the last one), converted to that slot's `color` and size limits;
- tracks progress, errors and cancellation per slot; one slot failing doesn't stop the other;
- aligns results by `OcrPage.index` and shows them side by side (same page, same view tab), with each slot's own
  overlays and timings;
- warns before loading when the selected variants together download or hold a lot of memory.

The same document can also be compared across two variants of one model (two slots, same manifest).

## Mapping the existing demos

| | OCRia-nano-1 | Indra OCR | Tesseract |
|---|---|---|---|
| `input` | `{ mode: 'document', accepts: ['pdf', 'image'] }` | `{ mode: 'page', color: 'gray', pdfDpi: 200, maxPixels: 20e6 }` | `{ mode: 'page', color: 'gray', pdfDpi: 300, maxPixels: 25e6 }` (no `maxSide`: downscaling costs accuracy) |
| `requirements` | none | `['wasm-jspi']` | none (no JSPI, WebGPU or cross-origin isolation) |
| variants | `fast` / `multilingual` / `full` | `quick` / `standard` / `full` | `fast` / `best` (English; `tessdata_fast` / `tessdata_best`) |
| model download | library fetches; adapter wraps it with `ctx.cachedFetch` | pinned `manifest.json`; adapter calls `ctx.fetchAssets` | tesseract.js downloads traineddata and keeps it in its own IndexedDB cache; its worker and core are bundled with the app |
| pages | `recognizeDocument` yields all pages after `parse()` returns | `recognizePage`, one call per rendered page | `recognizePage`, one call per rendered page (tesseract.js runs as a nested worker) |
| `unit` | `pt` | `px` | `px` |
| `source` | `text-layer` for pages that skipped OCR, else `ocr` | always `ocr` | always `ocr` |
| `image` | from the library's screenshots | filled in by the host from its render | filled in by the host |
| `assets` | embedded PDF images (`img_p1_1.jpg`) | none | none |
| `rotation` | `0` | from Indra's result | `0` (orientation detection would need `osd.traineddata`) |
| block `kind` | `heading`→heading, `paragraph`→text, `list_item`→list, `table`/`merged_table`→table, `figure`→figure, `code`→code, `rule`→rule, `page_header`/`page_footer` | `Section-Header`→heading, `Text`→text, `List-Group`→list, `Table`→table, `Picture`→figure, `Caption`, `Footnote`, `Table-Of-Contents`→toc, `Form`, `Page-Header`/`Page-Footer` | one block per paragraph, PSM 3 (automatic layout; tesseract.js defaults to 6, which drops tables); `FLOWING_TEXT`/`PULLOUT_TEXT`→text (`VERTICAL_TEXT` dropped: the English model only reads it as garbage), `HEADING_IN_COLUMN`→heading, `CAPTION_TEXT`→caption, `EQUATION`→formula, `TABLE`→table, `*_IMAGE`→figure, `HORZ_LINE`/`VERT_LINE`→rule |
| `raw` | LiteParse `LayoutBlock`s | Indra's `skew`, `vertical`, `source` | page confidence, psm, version and every word with box and confidence |

## Monorepo layout

pnpm workspace. Packages ship TypeScript source (no build step of their own); the app's Vite build bundles them, which
keeps each model's `new Worker(new URL('./worker.ts', import.meta.url))` working and gives every model its own worker
chunk.

```text
packages/
  protocol/            @browser-ocr/protocol   types only, no dependencies
  runtime/             @browser-ocr/runtime    serveOcrWorker, assets (Cache API + sha256), OcrEngine,
                                               rasterize (pdf.js), requirement checks
models/
  ocria-nano-1/        @browser-ocr/model-ocria-nano-1   manifest.ts, worker.ts
  indra-ocr/           @browser-ocr/model-indra-ocr      manifest.ts, worker.ts, python/, assets.json
  tesseract/           @browser-ocr/model-tesseract      manifest.ts, worker.ts (tesseract.js as a nested worker)
apps/
  web/                 Vite + React + Tailwind + shadcn: registry, picker, dropzone, viewer, comparison
```

Dependency direction: `protocol` ← `runtime` ← `models/*` ← `apps/web`. A model package depends only on `protocol`
and `runtime` plus its own engine libraries (LiteParse, Pyodide, ONNX Runtime Web, Tesseract.js). Version pins a
model needs at runtime (Pyodide and ONNX Runtime CDN URLs) live in the model package, not in the app's Vite config.

## Build order

1. Workspace scaffold, `protocol`, `runtime`, a minimal `apps/web` with one result view.
2. OCRia-nano-1 (document mode): first end-to-end path.
3. Indra OCR (page mode, Pyodide + JSPI): the other half of the protocol.
4. Full UI: picker, viewer with overlays, Markdown / rendered / JSON tabs.
5. Comparison mode.
6. GitHub Pages deploy.
7. Tesseract.js (done), then a streaming vision model.
