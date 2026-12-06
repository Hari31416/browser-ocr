# ![Browser OCR](apps/web/public/favicon.svg) Browser OCR

Live demo: [hari31416.github.io/browser-ocr](https://hari31416.github.io/browser-ocr/)

OCR models that run entirely in the browser behind one generic protocol. Pick a model and a variant, drop in a PDF or
an image, and get Markdown, structured JSON and bounding boxes back. Nothing is uploaded: models run in Web Workers
and only their files are downloaded (then cached by the browser).

Models so far: [OCRia-nano-1](https://huggingface.co/llamaindex/OCRia-nano-1) (document mode, LiteParse),
[Indra OCR](https://huggingface.co/datalab-to/indra-ocr) (page mode, Pyodide + ONNX Runtime Web; needs Chrome or Edge) and
[Tesseract](https://github.com/tesseract-ocr/tesseract) (page mode, tesseract.js; English; runs in any modern browser).

## Run

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm typecheck
pnpm lint
pnpm build        # static site in apps/web/dist
```

## Layout

```text
packages/protocol   types: model manifest, worker messages, normalized OcrPage
packages/runtime    worker-host, asset caching, rasterize (pdf.js), OcrEngine, requirement checks
models/*            one package per model: manifest.ts + worker.ts
apps/web            Vite + React + Tailwind + shadcn UI; src/models.ts is the registry
```

## Add a model

1. Create `models/<id>/` with a `manifest.ts` (a `ModelManifest`) and a `worker.ts` that implements an `OcrAdapter`
   and ends with `serveOcrWorker(adapter)`.
2. Add the package as a dependency of `apps/web` and one line to `apps/web/src/models.ts`.

The protocol, coordinate and block-kind rules, and how the OCRia and Indra demos map onto them are in
[docs/protocol.md](docs/protocol.md).
