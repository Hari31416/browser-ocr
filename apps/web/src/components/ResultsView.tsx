import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CopyButton } from '@/components/CopyButton'
import type { Overlay } from '@/components/PageViewer'
import { Elapsed, ProgressBar } from '@/components/Progress'
import { ResultColumn } from '@/components/ResultColumn'
import { clampStage } from '@/components/SplitHandle'
import { slotStats, type View } from '@/lib/format'
import { pageToJson } from '@/lib/json'
import { slotPageCount, type SlotRun } from '@/hooks/useOcrRun'

interface Pick {
  modelId: string
  variantId: string
}

interface Props {
  slots: SlotRun[]
  picks?: Pick[]
  busy: boolean
  onPickChange?: (slot: number, modelId: string, variantId: string) => void
  banner?: React.ReactNode
}

/** Compare columns: share of the column height given to the page image, the rest to the text. */
const STAGE_DEFAULT = 44
const STAGE_KEY = 'browser-ocr:stage-pct'

function readStage() {
  try {
    const saved = Number(localStorage.getItem(STAGE_KEY))
    return saved ? clampStage(saved) : STAGE_DEFAULT
  } catch {
    return STAGE_DEFAULT
  }
}

/** Shared page navigation, view tab, overlay choice and split-pane results workspace. */
export function ResultsView({ slots, picks, busy, onPickChange, banner }: Props) {
  const [pageIdx, setPageIdx] = useState(0)
  const [view, setView] = useState<View>('rendered')
  const [overlay, setOverlay] = useState<Overlay>('lines')
  // one split for both columns, so the two pages and the two texts stay level
  const [stagePct, setStagePct] = useState(readStage)
  const changeStage = (pct: number) => {
    setStagePct(pct)
    try {
      localStorage.setItem(STAGE_KEY, String(Math.round(pct)))
    } catch {
      // storage blocked: the split lasts for this visit only
    }
  }

  const compare = slots.length > 1
  const count = Math.max(1, ...slots.map(slotPageCount))
  const idx = Math.min(pageIdx, count - 1)
  const pending = slots.some((s) => !s.pages[idx] && s.phase !== 'error')

  const single = !compare ? slots[0] : undefined
  const singlePage = single?.pages[idx]
  const singleWorking = single ? single.phase === 'loading' || single.phase === 'running' : false
  const singleJson = useMemo(() => (singlePage ? pageToJson(singlePage) : ''), [singlePage])
  const singleMarkdown = singlePage?.markdown ?? single?.deltas[idx] ?? ''
  const singleCopy = view === 'json' ? singleJson : singleMarkdown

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
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-background px-3 py-1.5 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {count > 1 && (
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Previous page"
                disabled={idx === 0}
                onClick={() => setPageIdx(idx - 1)}
              >
                <ChevronLeft />
              </Button>
              <span className="min-w-26 text-center text-xs font-medium tabular-nums">
                Page {idx + 1} of {count}
                {pending && <span className="font-normal text-muted-foreground"> · pending</span>}
              </span>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Next page"
                disabled={idx >= count - 1}
                onClick={() => setPageIdx(idx + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
          )}

          <Tabs value={view} onValueChange={(v) => setView(v as View)}>
            <TabsList className="h-7">
              <TabsTrigger value="rendered" className="px-2 text-xs">
                Rendered
              </TabsTrigger>
              <TabsTrigger value="markdown" className="px-2 text-xs">
                Markdown
              </TabsTrigger>
              <TabsTrigger value="json" className="px-2 text-xs">
                JSON
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <Tabs value={overlay} onValueChange={(v) => setOverlay(v as Overlay)}>
            <TabsList className="h-7">
              <TabsTrigger value="lines" className="px-2 text-xs">
                Text lines
              </TabsTrigger>
              <TabsTrigger value="blocks" className="px-2 text-xs">
                Layout blocks
              </TabsTrigger>
              <TabsTrigger value="off" className="px-2 text-xs">
                Plain
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="flex items-center gap-2.5">
          {single ? (
            <>
              {singleWorking ? (
                <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                  <div className="hidden w-24 sm:block">
                    <ProgressBar fraction={single.fraction} />
                  </div>
                  <span className="max-w-52 truncate">
                    {single.status} · <Elapsed since={single.since} />
                  </span>
                </div>
              ) : (
                <span className="text-xs text-muted-foreground tabular-nums">{slotStats(single)}</span>
              )}
              <CopyButton text={singleCopy} />
            </>
          ) : (
            count > 1 && <span className="hidden text-xs text-muted-foreground xl:inline">Use arrow keys for pages</span>
          )}
        </div>
      </div>

      {banner}

      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        {slots.map((slot, i) => (
          <ResultColumn
            key={i}
            slot={slot}
            pageIdx={idx}
            view={view}
            overlay={overlay}
            compare={compare}
            stage={{ pct: stagePct, defaultPct: STAGE_DEFAULT, onChange: changeStage }}
            label={compare ? (i === 0 ? 'Left' : 'Right') : undefined}
            pick={picks?.[i]}
            busy={busy}
            onPickChange={onPickChange ? (m, v) => onPickChange(i, m, v) : undefined}
          />
        ))}
      </div>
    </section>
  )
}
