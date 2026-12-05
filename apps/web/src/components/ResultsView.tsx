import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Overlay } from '@/components/PageViewer'
import { ResultColumn, type View } from '@/components/ResultColumn'
import { slotPageCount, type SlotRun } from '@/hooks/useOcrRun'

/** Shared page navigation, view tab and overlay choice over one column per slot, aligned by page index. */
export function ResultsView({ name, slots }: { name: string; slots: SlotRun[] }) {
  const [pageIdx, setPageIdx] = useState(0)
  const [view, setView] = useState<View>('rendered')
  const [overlay, setOverlay] = useState<Overlay>('lines')

  const compare = slots.length > 1
  const count = Math.max(1, ...slots.map(slotPageCount))
  const idx = Math.min(pageIdx, count - 1)
  const pending = slots.some((s) => !s.pages[idx] && s.phase !== 'error')

  useEffect(() => {
    if (count < 2) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [role=combobox], [role=tab]')) return
      if (e.key === 'ArrowLeft') setPageIdx((i) => Math.max(0, i - 1))
      if (e.key === 'ArrowRight') setPageIdx((i) => Math.min(count - 1, i + 1))
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [count])

  return (
    <section className="flex flex-col gap-4">
      {compare && <p className="font-medium">{name}</p>}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {count > 1 && (
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label="Previous page" disabled={idx === 0} onClick={() => setPageIdx(idx - 1)}>
              <ChevronLeft />
            </Button>
            <span className="min-w-28 text-center text-sm tabular-nums">
              Page {idx + 1} of {count}
              {pending && <span className="text-muted-foreground"> · pending</span>}
            </span>
            <Button variant="outline" size="icon" aria-label="Next page" disabled={idx >= count - 1} onClick={() => setPageIdx(idx + 1)}>
              <ChevronRight />
            </Button>
          </div>
        )}
        <Tabs value={view} onValueChange={(v) => setView(v as View)}>
          <TabsList>
            <TabsTrigger value="rendered">Rendered</TabsTrigger>
            <TabsTrigger value="markdown">Markdown</TabsTrigger>
            <TabsTrigger value="json">JSON</TabsTrigger>
          </TabsList>
        </Tabs>
        <Tabs value={overlay} onValueChange={(v) => setOverlay(v as Overlay)}>
          <TabsList>
            <TabsTrigger value="lines">Text lines</TabsTrigger>
            <TabsTrigger value="blocks">Layout blocks</TabsTrigger>
            <TabsTrigger value="off">Plain</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className={compare ? 'grid gap-8 lg:grid-cols-2' : undefined}>
        {slots.map((slot, i) => (
          <ResultColumn
            key={i}
            slot={slot}
            pageIdx={idx}
            view={view}
            overlay={overlay}
            wide={!compare}
            title={compare ? undefined : name}
          />
        ))}
      </div>
    </section>
  )
}
