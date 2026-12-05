import type { BBox, BlockKind, OcrPage } from '@browser-ocr/protocol'

/** What python/browser_host.py returns for one page (boxes are on the upright page, in pixels). */
export interface IndraPage {
  markdown: string
  source: string
  rotation: number
  skew: number
  vertical: boolean
  timings: Record<string, number>
  lines: { box: BBox; text: string; conf: number }[]
  blocks: { label: string; bbox: BBox; text: string }[]
}

// BLOCK_CLASSES in python/indra_ocr/order_post.py, plus `Picture` (never produced by the released detector).
// Indra reports no LaTeX or table structure on blocks: math and tables live in the markdown only.
const KINDS: Record<string, BlockKind> = {
  Text: 'text',
  'Section-Header': 'heading',
  'List-Group': 'list',
  Table: 'table',
  Picture: 'figure',
  Caption: 'caption',
  Footnote: 'footnote',
  'Table-Of-Contents': 'toc',
  Form: 'form',
  'Page-Header': 'page-header',
  'Page-Footer': 'page-footer',
}

/** `width`/`height` are the size of the page that was sent, before Indra turned it upright. */
export function toPage(index: number, width: number, height: number, r: IndraPage): OcrPage {
  const turned = r.rotation % 180 !== 0
  return {
    index,
    width: turned ? height : width,
    height: turned ? width : height,
    unit: 'px',
    rotation: r.rotation,
    source: 'ocr',
    markdown: r.markdown,
    lines: r.lines.map((l) => ({ bbox: l.box, text: l.text, confidence: l.conf })),
    blocks: r.blocks.map((b) => ({ kind: KINDS[b.label] ?? 'other', label: b.label, bbox: b.bbox, text: b.text })),
    assets: {},
    timingsMs: r.timings,
    raw: { source: r.source, skew: r.skew, vertical: r.vertical },
  }
}
