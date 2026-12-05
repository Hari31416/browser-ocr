import type { ModelManifest, ModelVariant } from '@browser-ocr/protocol'
import { slotPageCount, type SlotRun } from '@/hooks/useOcrRun'

export type View = 'rendered' | 'markdown' | 'json'

export const formatBytes = (n: number) => `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`

export const variantLabel = (v: ModelVariant) => `${v.label} · ${formatBytes(v.downloadBytes)}`

export const defaultVariant = (m: ModelManifest) => (m.variants.find((v) => v.default) ?? m.variants[0]).id

export function slotStats(slot: SlotRun): string {
  if (slot.phase === 'error') return 'failed'
  const count = slotPageCount(slot)
  const done = Object.keys(slot.pages).length
  const ocrd = Object.values(slot.pages).filter((p) => p.source === 'ocr').length
  return [
    slot.pageCount && slot.phase !== 'done' ? `${done} of ${count} pages` : `${count} page${count === 1 ? '' : 's'}`,
    slot.phase === 'done' && ocrd < count ? `${ocrd} OCR'd, ${count - ocrd} text layer` : undefined,
    slot.ms != null ? `${(slot.ms / 1000).toFixed(1)}s` : undefined,
  ]
    .filter(Boolean)
    .join(' · ')
}
