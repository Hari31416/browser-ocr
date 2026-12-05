import type { KeyboardEvent, PointerEvent } from 'react'

export const STAGE_MIN = 20
export const STAGE_MAX = 80
export const clampStage = (pct: number) => Math.min(STAGE_MAX, Math.max(STAGE_MIN, pct))

interface Props {
  /** share of the parent's height given to the pane above, in percent */
  value: number
  onChange: (pct: number) => void
  /** restored on double-click */
  defaultValue: number
}

/** Horizontal divider between the page and the text in a compare column: drag, arrow keys, double-click to reset. */
export function SplitHandle({ value, onChange, defaultValue }: Props) {
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.parentElement?.getBoundingClientRect()
    if (!box || e.button !== 0) return
    e.preventDefault()
    const handle = e.currentTarget
    handle.setPointerCapture(e.pointerId)
    const move = (ev: globalThis.PointerEvent) => onChange(clampStage(((ev.clientY - box.top) / box.height) * 100))
    const stop = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', stop)
      handle.removeEventListener('pointercancel', stop)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', stop)
    handle.addEventListener('pointercancel', stop)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowUp: -5, ArrowDown: 5 }[e.key]
    if (step === undefined) return
    e.preventDefault()
    onChange(clampStage(value + step))
  }

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize page and text"
      aria-valuemin={STAGE_MIN}
      aria-valuemax={STAGE_MAX}
      aria-valuenow={Math.round(value)}
      title="Drag to resize · double-click to reset"
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onChange(defaultValue)}
      className="group relative z-10 -my-1.5 hidden h-3 shrink-0 cursor-row-resize touch-none items-center outline-none lg:flex"
    >
      <div className="h-px w-full bg-border transition-colors group-hover:h-0.5 group-hover:bg-foreground/30 group-focus-visible:h-0.5 group-focus-visible:bg-ring group-active:bg-foreground/50" />
    </div>
  )
}
