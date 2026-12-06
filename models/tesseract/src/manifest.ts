import type { ModelManifest } from '@browser-ocr/protocol'
import { profileBytes } from './profiles.ts'

export const manifest: ModelManifest = {
  id: 'tesseract',
  name: 'Tesseract',
  description:
    'The classic open-source OCR engine, compiled to WebAssembly with tesseract.js. English, printed text, returned as ' +
    'paragraphs with per-line and per-word confidence. Tables come back as rows of text without cells; no math or handwriting. Runs in any modern browser.',
  links: [
    { label: 'Tesseract', url: 'https://github.com/tesseract-ocr/tesseract' },
    { label: 'tesseract.js', url: 'https://github.com/naptha/tesseract.js' },
    { label: 'Traineddata', url: 'https://github.com/tesseract-ocr/tessdata_fast' },
  ],
  license: {
    name: 'Apache-2.0',
    url: 'https://github.com/tesseract-ocr/tesseract/blob/main/LICENSE',
    note: 'Tesseract and tesseract.js are Apache-2.0; the tessdata_fast / tessdata_best language models are Apache-2.0 too.',
  },
  requirements: [],
  // 300 dpi is what Tesseract is tuned for; no side limit, because downscaling costs accuracy
  input: { mode: 'page', color: 'gray', pdfDpi: 300, maxPixels: 25e6 },
  variants: [
    {
      id: 'fast',
      label: 'English · fast',
      hint: 'tessdata_fast: smaller and quicker, slightly less accurate',
      downloadBytes: profileBytes('fast'),
      capabilities: ['printed', 'layout'],
      default: true,
    },
    {
      id: 'best',
      label: 'English · best',
      hint: 'tessdata_best: the most accurate English model, about 4x the size',
      downloadBytes: profileBytes('best'),
      capabilities: ['printed', 'layout'],
    },
  ],
  createWorker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
}
