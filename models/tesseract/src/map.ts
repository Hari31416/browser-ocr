import type { BBox, BlockKind, OcrBlock, OcrLine, OcrPage } from '@browser-ocr/protocol'

interface Bbox {
  x0: number
  y0: number
  x1: number
  y1: number
}
interface TessWord {
  text: string
  confidence: number
  bbox: Bbox
}
interface TessLine {
  text: string
  confidence: number
  bbox: Bbox
  words: TessWord[]
}
interface TessParagraph {
  text: string
  confidence: number
  bbox: Bbox
  lines: TessLine[]
}
interface TessBlock {
  blocktype: string
  bbox: Bbox
  paragraphs: TessParagraph[]
}
/** The parts of tesseract.js' recognize result we read (`output.blocks` must be on). */
export interface TessPage {
  blocks: TessBlock[] | null
  confidence: number
  psm: string
  version: string
}

// Tesseract's page-segmentation block types (PolyBlockType). The JSON output reports them by number.
const BLOCK_TYPES = [
  'UNKNOWN', 'FLOWING_TEXT', 'HEADING_IN_COLUMN', 'PULLOUT_TEXT', 'EQUATION', 'INLINE_EQUATION', 'TABLE',
  'VERTICAL_TEXT', 'CAPTION_TEXT', 'FLOWING_IMAGE', 'HEADING_IMAGE', 'PULLOUT_IMAGE', 'HORZ_LINE', 'VERT_LINE', 'NOISE',
]
const KINDS: Record<string, BlockKind> = {
  FLOWING_TEXT: 'text',
  PULLOUT_TEXT: 'text',
  HEADING_IN_COLUMN: 'heading',
  CAPTION_TEXT: 'caption',
  EQUATION: 'formula',
  INLINE_EQUATION: 'formula',
  TABLE: 'table',
  FLOWING_IMAGE: 'figure',
  HEADING_IMAGE: 'figure',
  PULLOUT_IMAGE: 'figure',
  HORZ_LINE: 'rule',
  VERT_LINE: 'rule',
}

const box = (b: Bbox): BBox => [b.x0, b.y0, b.x1, b.y1]
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

export function toPage(index: number, width: number, height: number, page: TessPage, ms: number): OcrPage {
  const lines: OcrLine[] = []
  const blocks: OcrBlock[] = []
  const markdown: string[] = []
  const words: { text: string; bbox: BBox; confidence: number }[] = []

  for (const block of page.blocks ?? []) {
    const type = BLOCK_TYPES[Number(block.blocktype)] ?? block.blocktype
    // the horizontal English model misreads what layout analysis takes for vertical text (often a column of list
    // numbers) into garbage, so those blocks are left out
    if (type === 'VERTICAL_TEXT') continue
    const kind = KINDS[type] ?? 'other'
    for (const para of block.paragraphs) {
      const kept = para.lines.filter((l) => l.text.trim())
      const first = lines.length
      for (const line of para.lines) {
        const text = oneLine(line.text)
        if (!text) continue
        lines.push({ bbox: box(line.bbox), text, confidence: line.confidence / 100 })
        for (const w of line.words) words.push({ text: w.text, bbox: box(w.bbox), confidence: w.confidence / 100 })
      }
      const text = oneLine(para.lines.map((l) => l.text).join(' '))
      if (!text) continue
      blocks.push({
        kind,
        label: type,
        bbox: box(para.bbox),
        text,
        lineIndices: Array.from({ length: lines.length - first }, (_, i) => first + i),
      })
      // Tesseract gives table rows but no cells: keep each row on its own line
      markdown.push(
        kind === 'heading' ? `## ${text}`
        : kind === 'table' ? kept.map((l) => oneLine(l.text)).join('  \n')
        : text,
      )
    }
  }

  return {
    index,
    width,
    height,
    unit: 'px',
    rotation: 0, // orientation detection needs osd.traineddata, which is not downloaded
    source: 'ocr',
    markdown: markdown.join('\n\n'),
    lines,
    blocks,
    assets: {},
    timingsMs: { recognize: ms },
    raw: { confidence: page.confidence / 100, psm: page.psm, version: page.version, words },
  }
}
