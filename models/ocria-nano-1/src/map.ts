import type { BBox, BlockKind, OcrBlock, OcrLine, OcrPage } from '@browser-ocr/protocol'
import type { ExtractedImage, LayoutBlock, ParsedPage, ScreenshotResult } from '@llamaindex/liteparse-wasm'

const KINDS: Record<string, BlockKind> = {
  heading: 'heading',
  paragraph: 'text',
  list_item: 'list',
  table: 'table',
  merged_table: 'table',
  figure: 'figure',
  code: 'code',
  rule: 'rule',
  page_header: 'page-header',
  page_footer: 'page-footer',
}

const box = (b: { x: number; y: number; width: number; height: number }): BBox => [b.x, b.y, b.x + b.width, b.y + b.height]

function toBlock(b: LayoutBlock): OcrBlock {
  const out: OcrBlock = { kind: KINDS[b.kind] ?? 'other', label: b.kind }
  if (b.bbox) out.bbox = box(b.bbox)
  const text = b.text ?? b.lines?.join('\n')
  if (text) out.text = text
  if (b.textItemIndices.length) out.lineIndices = b.textItemIndices
  if (b.rows)
    out.table = { header: b.header?.map((c) => c.text), rows: b.rows.map((r) => r.map((c) => c.text)) }
  return out
}

// drop the always-present false/undefined flags so the JSON stays readable
const clean = (b: LayoutBlock): unknown => JSON.parse(JSON.stringify(b, (_, v) => (v === false ? undefined : v)))

/** `needsOcr` is the probe's verdict for this page, when it could be determined. */
export function toPage(
  p: ParsedPage,
  shot: ScreenshotResult | undefined,
  images: ExtractedImage[],
  needsOcr: boolean | undefined,
): OcrPage {
  const assets: Record<string, Blob> = {}
  for (const img of images) {
    if (img.page !== p.pageNum || !img.bytes.length) continue
    const type = img.format === 'jpg' ? 'image/jpeg' : `image/${img.format}`
    assets[`img_${img.id}.${img.format}`] = new Blob([new Uint8Array(img.bytes)], { type })
  }
  const blocks = p.blocks ?? []
  const lines: OcrLine[] = p.textItems.map((t) => ({ bbox: box(t), text: t.text, confidence: t.confidence }))
  return {
    index: p.pageNum - 1,
    width: p.width,
    height: p.height,
    unit: 'pt',
    rotation: 0,
    source: needsOcr === false ? 'text-layer' : 'ocr',
    markdown: p.markdown,
    lines,
    blocks: blocks.map(toBlock),
    image: shot ? new Blob([new Uint8Array(shot.imageBytes)], { type: 'image/png' }) : undefined,
    assets,
    raw: blocks.map(clean),
  }
}
