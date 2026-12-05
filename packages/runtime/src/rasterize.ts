import * as pdfjs from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { OcrError, type InputSpec } from '@browser-ocr/protocol'
import { isPdf } from './is-pdf.ts'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker

export type PageSpec = Extract<InputSpec, { mode: 'page' }>

export interface RasterPage {
  /** row-major; 1 byte per pixel for `gray`, 4 for `rgba` */
  pixels: Uint8Array
  width: number
  height: number
  color: 'gray' | 'rgba'
  /** colour image of exactly these pixels, for display */
  preview: Blob
}

export interface Source {
  count: number
  render(index: number, spec: PageSpec): Promise<RasterPage>
  close(): void
}

/** Scale that keeps a `w`×`h` page within the spec's pixel and side limits, never above `limit`. */
function fit(w: number, h: number, spec: PageSpec, limit: number) {
  const bySide = spec.maxSide ? spec.maxSide / Math.max(w, h) : Infinity
  return Math.min(limit, Math.sqrt(spec.maxPixels / (w * h)), bySide)
}

function newCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff' // transparent pages/images read as white paper
  ctx.fillRect(0, 0, c.width, c.height)
  return c
}

function fromCanvas(canvas: HTMLCanvasElement, color: 'gray' | 'rgba'): Promise<RasterPage> {
  const { width, height } = canvas
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
  let pixels: Uint8Array
  if (color === 'rgba') pixels = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  else {
    pixels = new Uint8Array(width * height)
    for (let i = 0, j = 0; i < pixels.length; i++, j += 4)
      pixels[i] = (data[j] * 299 + data[j + 1] * 587 + data[j + 2] * 114) / 1000
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (preview) =>
        preview
          ? resolve({ pixels, width, height, color, preview })
          : reject(new OcrError('internal', 'Could not encode the page')),
      'image/jpeg',
      0.85,
    ),
  )
}

/** Opens a PDF or an image for page-by-page rendering. Throws `OcrError('bad-input')` when it can't. */
export async function openSource(bytes: Uint8Array): Promise<Source> {
  if (isPdf(bytes)) {
    const task = pdfjs.getDocument({ data: bytes.slice() })
    let doc: pdfjs.PDFDocumentProxy
    try {
      doc = await task.promise
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      throw new OcrError('bad-input', /password/i.test(msg) ? 'This PDF is password-protected.' : `Could not open the PDF (${msg})`)
    }
    return {
      count: doc.numPages,
      async render(i, spec) {
        const page = await doc.getPage(i + 1)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: fit(base.width, base.height, spec, spec.pdfDpi / 72) })
        const canvas = newCanvas(viewport.width, viewport.height)
        await page.render({ canvas, viewport }).promise
        page.cleanup()
        return fromCanvas(canvas, spec.color)
      },
      close: () => void task.destroy(),
    }
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(new Blob([bytes.slice()]))
  } catch {
    throw new OcrError('bad-input', 'Not a PDF or an image this browser can decode (PNG, JPEG, WebP, GIF, BMP).')
  }
  return {
    count: 1,
    async render(_, spec) {
      const k = fit(bitmap.width, bitmap.height, spec, 1)
      const canvas = newCanvas(bitmap.width * k, bitmap.height * k)
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      return fromCanvas(canvas, spec.color)
    },
    close: () => bitmap.close(),
  }
}

/** Turns an image counter-clockwise by a multiple of 90°, to match the upright page a model read. */
export async function rotatePreview(blob: Blob, degrees: number): Promise<Blob> {
  const turns = ((Math.round(degrees / 90) % 4) + 4) % 4
  if (turns === 0) return blob
  const bmp = await createImageBitmap(blob)
  const swap = turns % 2 === 1
  const c = document.createElement('canvas')
  c.width = swap ? bmp.height : bmp.width
  c.height = swap ? bmp.width : bmp.height
  const ctx = c.getContext('2d')!
  ctx.translate(c.width / 2, c.height / 2)
  ctx.rotate((-turns * Math.PI) / 2)
  ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2)
  bmp.close()
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new OcrError('internal', 'rotate failed'))), 'image/jpeg', 0.85))
}
