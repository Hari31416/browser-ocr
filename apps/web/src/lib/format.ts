import type { ModelVariant } from '@browser-ocr/protocol'

export const formatBytes = (n: number) => `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`

export const variantLabel = (v: ModelVariant) => `${v.label} · ${formatBytes(v.downloadBytes)}`
