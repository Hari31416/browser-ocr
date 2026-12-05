import { useEffect, useMemo, useRef, useState } from 'react'
import type { BBox, OcrPage } from '@browser-ocr/protocol'
import { KIND_COLORS, kindName } from '@/lib/blocks'

export type Overlay = 'lines' | 'blocks' | 'off'

const LINE_COLOR = '#0ea5e9'

function pct([x0, y0, x1, y1]: BBox, page: OcrPage) {
  return {
    left: `${(x0 / page.width) * 100}%`,
    top: `${(y0 / page.height) * 100}%`,
    width: `${((x1 - x0) / page.width) * 100}%`,
    height: `${((y1 - y0) / page.height) * 100}%`,
  }
}

const area = ([x0, y0, x1, y1]: BBox) => (x1 - x0) * (y1 - y0)
const tint = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`

interface Item {
  key: number
  box: BBox
  color: string
  title: string
  text?: string
  meta?: string
}

/** The page image with the chosen overlay; the choice is made by the parent so a comparison shares it. */
export function PageViewer({ page, overlay: choice }: { page: OcrPage; overlay: Overlay }) {
  const hasLines = page.lines.length > 0
  const hasBlocks = page.blocks.some((b) => b.bbox)
  // the chosen overlay may not exist on this page (e.g. a text-only model): fall back to what does
  const overlay: Overlay =
    choice === 'lines' && !hasLines ? (hasBlocks ? 'blocks' : 'off') : choice === 'blocks' && !hasBlocks ? 'off' : choice
  const [active, setActive] = useState<number | null>(null)
  const [mouse, setMouse] = useState({ x: 0, y: 0 })
  const frame = useRef<HTMLDivElement>(null)
  const url = useMemo(() => (page.image ? URL.createObjectURL(page.image) : undefined), [page.image])
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url])
  useEffect(() => setActive(null), [page, overlay])

  const kinds = [...new Set(page.blocks.map((b) => b.kind))]

  // Larger boxes first, so smaller ones are painted on top and stay hoverable when boxes overlap or nest.
  const items = useMemo<Item[]>(() => {
    const list: Item[] =
      overlay === 'lines'
        ? page.lines.map((l, i) => ({
            key: i,
            box: l.bbox,
            color: LINE_COLOR,
            title: 'text line',
            text: l.text,
            meta: l.confidence != null ? `confidence ${(l.confidence * 100).toFixed(0)}%` : undefined,
          }))
        : overlay === 'blocks'
          ? page.blocks.flatMap((b, i) =>
              b.bbox
                ? [
                    {
                      key: i,
                      box: b.bbox,
                      color: KIND_COLORS[b.kind],
                      title: kindName(b.label),
                      text: b.text,
                      meta: b.table ? `${b.table.rows.length + (b.table.header ? 1 : 0)} rows` : undefined,
                    },
                  ]
                : [],
            )
          : []
    return list.sort((a, b) => area(b.box) - area(a.box))
  }, [overlay, page])

  const hovered = items.find((it) => it.key === active)
  const fw = frame.current?.clientWidth ?? 0
  const fh = frame.current?.clientHeight ?? 0

  return (
    <div className="flex flex-col gap-3">
      {overlay === 'blocks' && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          {kinds.map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px]" style={{ background: KIND_COLORS[k] }} />
              {kindName(k)}
            </li>
          ))}
        </ul>
      )}

      <div
        ref={frame}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          setMouse({ x: e.clientX - r.left, y: e.clientY - r.top })
        }}
        onMouseLeave={() => setActive(null)}
        className="relative w-full overflow-hidden rounded-lg border bg-white shadow-sm"
        style={{ aspectRatio: `${page.width} / ${page.height}` }}
      >
        {url && <img src={url} alt={`Page ${page.index + 1}`} className="absolute inset-0 size-full" draggable={false} />}

        {items.map((it) => {
          const on = it.key === active
          const dim = active != null && !on
          return (
            <div
              key={it.key}
              onMouseEnter={() => setActive(it.key)}
              className="absolute rounded-[3px] border transition-[opacity,background-color] duration-100"
              style={{
                ...pct(it.box, page),
                borderColor: it.color,
                borderWidth: on ? 2 : 1,
                background: tint(it.color, on ? 32 : 10),
                opacity: dim ? 0.3 : 1,
                zIndex: on ? 10 : undefined,
              }}
            />
          )
        })}

        {hovered && (
          <div
            className="pointer-events-none absolute z-20 max-w-64 rounded-md border bg-popover px-2.5 py-2 text-xs text-popover-foreground shadow-lg"
            style={{
              left: mouse.x + (mouse.x > fw * 0.55 ? -14 : 14),
              top: mouse.y + (mouse.y > fh * 0.8 ? -14 : 14),
              transform: `translate(${mouse.x > fw * 0.55 ? '-100%' : '0'}, ${mouse.y > fh * 0.8 ? '-100%' : '0'})`,
            }}
          >
            <div className="flex items-center gap-1.5 font-medium">
              <span className="size-2.5 rounded-[3px]" style={{ background: hovered.color }} />
              {hovered.title}
              {hovered.meta && <span className="font-normal text-muted-foreground">· {hovered.meta}</span>}
            </div>
            {hovered.text && <p className="mt-1 line-clamp-5 break-words">{hovered.text}</p>}
            <p className="mt-1 text-[0.7rem] text-muted-foreground tabular-nums">
              x {Math.round(hovered.box[0])} · y {Math.round(hovered.box[1])} · {Math.round(hovered.box[2] - hovered.box[0])}×
              {Math.round(hovered.box[3] - hovered.box[1])} {page.unit}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
