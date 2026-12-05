import { useMemo } from 'react'
import type { OcrPage } from '@browser-ocr/protocol'
import { CopyButton } from '@/components/CopyButton'
import { MarkdownView } from '@/components/MarkdownView'
import { ModelPicker } from '@/components/ModelPicker'
import { PageViewer, type Overlay } from '@/components/PageViewer'
import { SplitHandle } from '@/components/SplitHandle'
import { Elapsed, ProgressBar } from '@/components/Progress'
import { slotStats, type View } from '@/lib/format'
import { pageToJson } from '@/lib/json'
import type { SlotRun } from '@/hooks/useOcrRun'

interface Pick {
  modelId: string
  variantId: string
}

interface Props {
  slot: SlotRun
  pageIdx: number
  view: View
  overlay: Overlay
  compare: boolean
  /** compare mode: the adjustable page/text split, shared by both columns */
  stage: { pct: number; defaultPct: number; onChange: (pct: number) => void }
  label?: string
  pick?: Pick
  busy?: boolean
  onPickChange?: (modelId: string, variantId: string) => void
}

/** `quiet`: the toolbar already shows this slot's progress (single mode), so don't repeat it. */
function WorkingBox({ slot, pageIdx, quiet = false }: { slot: SlotRun; pageIdx: number; quiet?: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      {quiet ? (
        <p className="text-sm text-muted-foreground">
          {slot.phase === 'loading' ? 'Loading models…' : `Reading page ${pageIdx + 1}…`}
        </p>
      ) : (
        <>
          <div className="w-full max-w-sm">
            <ProgressBar fraction={slot.fraction} />
          </div>
          <p className="text-sm text-muted-foreground">
            {slot.status} · <Elapsed since={slot.since} />
          </p>
        </>
      )}
      {slot.phase === 'loading' && (
        <p className="max-w-sm text-xs text-muted-foreground/80">
          Models are downloaded once and kept in this browser. OCR runs on one thread: expect a few seconds per page.
        </p>
      )}
    </div>
  )
}

function ErrorBox({ name, error }: { name: string; error?: string }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg border border-destructive/40 bg-destructive/5 p-5">
        <p className="font-medium text-foreground">{name} could not read this document</p>
        <p className="mt-1.5 text-sm text-muted-foreground break-words">{error}</p>
      </div>
    </div>
  )
}

function OutputContent({
  view,
  page,
  markdown,
  json,
  working,
  pageIdx,
}: {
  view: View
  page?: OcrPage
  markdown: string
  json: string
  working: boolean
  pageIdx: number
}) {
  if (view === 'rendered') {
    if (!markdown.trim() && working && !page) {
      return <p className="text-sm text-muted-foreground">Waiting for page {pageIdx + 1}…</p>
    }
    return <MarkdownView images={page?.assets ?? {}}>{markdown}</MarkdownView>
  }
  if (view === 'markdown') {
    return (
      <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
        {markdown || (working ? `Waiting for page ${pageIdx + 1}…` : 'No text found on this page.')}
      </pre>
    )
  }
  return <pre className="font-mono text-xs leading-relaxed">{json || 'This page is not finished yet.'}</pre>
}

/** Renders one model slot: split stage+output in single mode, or header+stacked panes in compare mode. */
export function ResultColumn({ slot, pageIdx, view, overlay, compare, stage, label = '', pick, busy = false, onPickChange }: Props) {
  const page = slot.pages[pageIdx]
  const delta = slot.deltas[pageIdx]
  const markdown = page?.markdown ?? delta ?? ''
  const json = useMemo(() => (page ? pageToJson(page) : ''), [page])
  const working = slot.phase === 'loading' || slot.phase === 'running'
  const copyValue = view === 'json' ? json : markdown

  if (!compare) {
    return (
      <>
        <div className="flex min-h-64 min-w-0 flex-col overflow-hidden bg-muted/30 dark:bg-muted/15 lg:min-h-0">
          {page ? (
            <PageViewer page={page} overlay={overlay} />
          ) : slot.phase === 'error' ? (
            <ErrorBox name={slot.manifest.name} error={slot.error} />
          ) : working ? (
            <WorkingBox slot={slot} pageIdx={pageIdx} quiet />
          ) : (
            <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
              This model returned nothing for page {pageIdx + 1}.
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col bg-background lg:min-h-0 lg:overflow-hidden">
          {slot.phase === 'error' && page && (
            <div className="shrink-0 border-b border-destructive/30 bg-destructive/5 px-4 py-2 text-xs text-destructive break-words">
              {slot.error}
            </div>
          )}
          <div className="p-4 sm:p-6 lg:min-h-0 lg:flex-1 lg:overflow-auto">
            <OutputContent view={view} page={page} markdown={markdown} json={json} working={working} pageIdx={pageIdx} />
          </div>
        </div>
      </>
    )
  }

  return (
    <div className="flex min-w-0 flex-col lg:min-h-0 lg:overflow-hidden">
      <div className="relative flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-muted/20 px-3 py-2">
        {pick && onPickChange ? (
          <ModelPicker
            label={label}
            modelId={pick.modelId}
            variantId={pick.variantId}
            disabled={busy}
            onChange={onPickChange}
          />
        ) : (
          <span className="text-sm font-medium">{slot.manifest.name}</span>
        )}
        <div className="flex items-center gap-1.5">
          <span className="max-w-44 truncate text-xs text-muted-foreground tabular-nums">
            {working ? (
              <>
                {slot.status} · <Elapsed since={slot.since} />
              </>
            ) : (
              slotStats(slot)
            )}
          </span>
          <CopyButton text={copyValue} />
        </div>
        {working && (
          <ProgressBar fraction={slot.fraction} className="absolute inset-x-0 bottom-0 h-0.5 rounded-none bg-transparent" />
        )}
      </div>

      <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        {slot.phase === 'error' && !page ? (
          <ErrorBox name={slot.manifest.name} error={slot.error} />
        ) : !page && working && !delta ? (
          <WorkingBox slot={slot} pageIdx={pageIdx} />
        ) : !page && slot.phase === 'done' ? (
          <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
            This model returned nothing for page {pageIdx + 1}.
          </div>
        ) : (
          <>
            <div
              className="flex flex-col border-b bg-muted/30 dark:bg-muted/15 lg:h-(--stage) lg:min-h-[160px] lg:shrink-0 lg:overflow-hidden lg:border-b-0"
              style={{ '--stage': `${stage.pct}%` } as React.CSSProperties}
            >
              {page ? (
                <PageViewer page={page} overlay={overlay} />
              ) : (
                <div className="flex flex-1 items-center justify-center p-4 text-sm text-muted-foreground">
                  Page {pageIdx + 1} is being read…
                </div>
              )}
            </div>
            <SplitHandle value={stage.pct} defaultValue={stage.defaultPct} onChange={stage.onChange} />
            <div className="flex flex-col bg-background lg:min-h-[160px] lg:flex-1">
              {slot.phase === 'error' && (
                <div className="shrink-0 border-b border-destructive/30 bg-destructive/5 px-4 py-2 text-xs text-destructive break-words">
                  {slot.error}
                </div>
              )}
              <div className="p-4 lg:min-h-0 lg:flex-1 lg:overflow-auto">
                <OutputContent view={view} page={page} markdown={markdown} json={json} working={working} pageIdx={pageIdx} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
