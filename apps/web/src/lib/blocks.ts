import type { BlockKind } from '@browser-ocr/protocol'

/** Overlay colours, keyed by canonical block kind. */
export const KIND_COLORS: Record<BlockKind, string> = {
  heading: '#e11d48',
  text: '#2563eb',
  list: '#7c3aed',
  table: '#059669',
  figure: '#d97706',
  caption: '#ca8a04',
  footnote: '#65a30d',
  formula: '#4f46e5',
  code: '#0891b2',
  'page-header': '#c026d3',
  'page-footer': '#db2777',
  toc: '#0284c7',
  form: '#ea580c',
  rule: '#64748b',
  other: '#6b7280',
}

export const kindName = (kind: string) => kind.replaceAll('-', ' ').replaceAll('_', ' ')
