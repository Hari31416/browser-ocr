import type { ModelManifest } from '@browser-ocr/protocol'
import { profileBytes } from './profiles.ts'

export const manifest: ModelManifest = {
  id: 'indra-ocr',
  name: 'Indra OCR',
  description:
    'A 1M-parameter CPU OCR pipeline for text, tables, handwriting and LaTeX math in 80+ languages. The unmodified ' +
    'Python package runs in Pyodide on top of ONNX Runtime Web. Every PDF page is rendered at 200 dpi and OCR’d; ' +
    'pictures are not extracted. Needs a recent Chrome or Edge.',
  links: [
    { label: 'Model card', url: 'https://huggingface.co/datalab-to/indra-ocr' },
    { label: 'Indra', url: 'https://github.com/datalab-to/indra' },
  ],
  license: {
    name: 'Modified OpenRAIL-M',
    url: 'https://huggingface.co/datalab-to/indra-ocr/blob/main/README.md',
    note: 'Weights are free for research, personal use and qualifying startups, and not for use that competes with Datalab’s API. Code: Apache-2.0.',
  },
  requirements: ['wasm-jspi'],
  input: { mode: 'page', color: 'gray', pdfDpi: 200, maxPixels: 20e6 },
  variants: [
    {
      id: 'quick',
      label: 'Latin text',
      hint: 'Line detection, Latin OCR, layout and reading order',
      downloadBytes: profileBytes('quick'),
      capabilities: ['printed', 'layout', 'reading-order'],
    },
    {
      id: 'standard',
      label: 'Text, tables and math',
      hint: 'Adds learned table structure and LaTeX math recognition',
      downloadBytes: profileBytes('standard'),
      capabilities: ['printed', 'layout', 'reading-order', 'tables', 'math'],
      default: true,
    },
    {
      id: 'full',
      label: 'Everything',
      hint: 'Adds CJK, Arabic/Hebrew and 80+ other scripts, plus handwriting',
      downloadBytes: profileBytes('full'),
      capabilities: ['printed', 'layout', 'reading-order', 'tables', 'math', 'multilingual', 'handwriting'],
    },
  ],
  createWorker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
}
