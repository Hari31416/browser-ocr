import type { ModelManifest } from '@browser-ocr/protocol'
import { PROFILES } from './profiles.ts'

export const manifest: ModelManifest = {
  id: 'ocria-nano-1',
  name: 'OCRia-nano-1',
  description:
    'An 8.1M-parameter OCR, table and layout pipeline from LlamaIndex. Pages with a PDF text layer are not OCR’d. ' +
    'Equations are not recognized (math comes out as garbled text, not LaTeX) and charts are not converted to tables.',
  links: [
    { label: 'Model card', url: 'https://huggingface.co/llamaindex/OCRia-nano-1' },
    { label: 'Technical report', url: 'https://www.llamaindex.ai/ocria/ocria-nano-1-report.pdf' },
    { label: 'LiteParse', url: 'https://github.com/run-llama/liteparse' },
  ],
  license: {
    name: 'OCRia-nano-1 Model License',
    url: 'https://huggingface.co/llamaindex/OCRia-nano-1/blob/main/LICENSE',
    note: 'Free for research, personal use and small organizations. Runtime: LiteParse, Apache-2.0.',
  },
  requirements: [],
  input: { mode: 'document', accepts: ['pdf', 'image'] },
  variants: [
    {
      id: 'fast',
      label: 'Latin text only',
      hint: 'Detector, router and Latin recognizer',
      downloadBytes: PROFILES.fast.bytes,
      capabilities: ['printed', 'pdf-text-layer'],
    },
    {
      id: 'multilingual',
      label: 'All scripts',
      hint: 'Adds CJK, Arabic/Hebrew and ~17 other scripts',
      downloadBytes: PROFILES.multilingual.bytes,
      capabilities: ['printed', 'multilingual', 'pdf-text-layer'],
    },
    {
      id: 'full',
      label: 'All scripts + tables & layout',
      hint: 'Adds LayoutNet for tables, headings and lists',
      downloadBytes: PROFILES.full.bytes,
      capabilities: ['printed', 'multilingual', 'tables', 'layout', 'reading-order', 'figures', 'pdf-text-layer'],
      default: true,
    },
  ],
  createWorker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
}
