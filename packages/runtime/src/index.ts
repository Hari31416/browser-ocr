// Main-thread side of the runtime. Worker-only code lives in `@browser-ocr/runtime/worker`; pdf.js code in `@browser-ocr/runtime/rasterize`.
export { OcrEngine, type Progress, type RecognizeHandlers } from './engine.ts'
export { Comparison, type Slot, type SlotHandlers } from './compare.ts'
export { checkRequirements, type RequirementCheck } from './requirements.ts'
export { isPdf } from './is-pdf.ts'
export type { PageSpec, RasterPage, Source } from './rasterize.ts'
