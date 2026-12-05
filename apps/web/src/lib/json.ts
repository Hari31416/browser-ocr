import type { OcrPage } from '@browser-ocr/protocol'

const round = (_: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)

/** JSON.stringify variant that keeps short objects/arrays (boxes, index lists) on one line. */
function pretty(v: unknown, indent = ''): string {
  const flat = JSON.stringify(v)
  if (flat === undefined) return 'null'
  if (flat.length <= 150 || typeof v !== 'object' || v === null) return flat
  const next = indent + '  '
  if (Array.isArray(v)) return `[\n${v.map((x) => next + pretty(x, next)).join(',\n')}\n${indent}]`
  const entries = Object.entries(v).filter(([, x]) => x !== undefined)
  return `{\n${entries.map(([k, x]) => `${next}${JSON.stringify(k)}: ${pretty(x, next)}`).join(',\n')}\n${indent}}`
}

/** One page as structured output: normalized blocks and lines, plus the model's own result under `raw`. */
export function pageToJson(page: OcrPage): string {
  const data = {
    page: page.index + 1,
    width: page.width,
    height: page.height,
    unit: page.unit,
    rotation: page.rotation,
    source: page.source,
    coordinates: 'bbox = [x0, y0, x1, y1], origin top-left, on the upright page',
    timingsMs: page.timingsMs,
    assets: Object.keys(page.assets),
    blocks: page.blocks,
    lines: page.lines,
    raw: page.raw,
  }
  return pretty(JSON.parse(JSON.stringify(data, round)))
}
