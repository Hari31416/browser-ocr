import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Elapsed, ProgressBar } from '@/components/Progress'
import { MarkdownView } from '@/components/MarkdownView'
import { PageViewer, type Overlay } from '@/components/PageViewer'
import { copyText } from '@/lib/copy'
import { variantLabel } from '@/lib/format'
import { pageToJson } from '@/lib/json'
import { slotPageCount, type SlotRun } from '@/hooks/useOcrRun'

export type View = 'rendered' | 'markdown' | 'json'

interface Props {
  slot: SlotRun
  pageIdx: number
  view: View
  overlay: Overlay
  /** single mode: page and text side by side; compare mode: stacked, as the column is narrow */
  wide: boolean
  /** the file name, shown as the title in single mode */
  title?: string
}

const pane = 'max-h-[75vh] overflow-auto rounded-lg border'

function Header({ slot, title, text }: { slot: SlotRun; title?: string; text: string }) {
  const count = slotPageCount(slot)
  const ocrd = Object.values(slot.pages).filter((p) => p.source === 'ocr').length
  const done = Object.keys(slot.pages).length
  const stats =
    slot.phase === 'error'
      ? 'failed'
      : [
          slot.pageCount && slot.phase !== 'done' ? `${done} of ${count} pages` : `${count} page${count === 1 ? '' : 's'}`,
          slot.phase === 'done' && ocrd < count ? `${ocrd} OCR'd, ${count - ocrd} text layer` : undefined,
          slot.ms != null ? `${(slot.ms / 1000).toFixed(1)}s` : undefined,
        ]
          .filter(Boolean)
          .join(' · ')
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <p className="min-w-0 font-medium break-words">
        {title ?? slot.manifest.name}
        {!title && (
          <span className="font-normal text-muted-foreground">
            {' '}
            · {variantLabel(slot.manifest.variants.find((v) => v.id === slot.variantId) ?? slot.manifest.variants[0])}
          </span>
        )}
      </p>
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        {stats}
        {text && <CopyButton text={text} />}
      </p>
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={async () => {
        setCopied((await copyText(text)) ? 'ok' : 'fail')
        setTimeout(() => setCopied(null), 1500)
      }}
    >
      {copied === 'ok' ? 'Copied' : copied === 'fail' ? 'Copy failed' : 'Copy'}
    </Button>
  )
}

function Working({ slot, compact }: { slot: SlotRun; compact?: boolean }) {
  return (
    <div
      className={
        compact
          ? 'flex flex-col gap-1.5'
          : 'flex min-h-72 flex-col items-center justify-center gap-3 rounded-2xl border px-6 text-center'
      }
    >
      <div className={compact ? 'w-full' : 'w-full max-w-md'}>
        <ProgressBar fraction={slot.fraction} />
      </div>
      <p className="text-sm text-muted-foreground">
        {slot.status} · <Elapsed since={slot.since} />
      </p>
      {!compact && slot.phase === 'loading' && (
        <p className="max-w-md text-xs text-muted-foreground">
          Models are downloaded once and kept in this browser. OCR runs on one thread: expect a few seconds per page.
        </p>
      )}
    </div>
  )
}

/** One slot's result for the current page: header, page with overlay, and the text in the chosen view. */
export function ResultColumn({ slot, pageIdx, view, overlay, wide, title }: Props) {
  const page = slot.pages[pageIdx]
  const delta = slot.deltas[pageIdx]
  const markdown = page?.markdown ?? delta ?? ''
  const json = useMemo(() => (page ? pageToJson(page) : ''), [page])
  const working = slot.phase === 'loading' || slot.phase === 'running'

  if (slot.phase === 'error' && !page)
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <Header slot={slot} title={title} text="" />
        <div className="rounded-2xl border border-destructive/40 p-6">
          <p className="font-medium">{slot.manifest.name} could not read this document</p>
          <p className="mt-1 text-sm text-muted-foreground break-words">{slot.error}</p>
        </div>
      </div>
    )

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Header slot={slot} title={title} text={view === 'json' ? json : markdown} />
      {slot.phase === 'error' && <p className="text-sm text-destructive break-words">{slot.error}</p>}
      {working && page && <Working slot={slot} compact />}
      {!page && working && !delta && <Working slot={slot} />}
      {!page && slot.phase === 'done' && (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">This model returned nothing for page {pageIdx + 1}.</p>
      )}
      {(page || (working && delta)) && (
        <div className={wide ? 'grid gap-6 lg:grid-cols-2' : 'flex flex-col gap-4'}>
          {page ? (
            <PageViewer page={page} overlay={overlay} />
          ) : (
            <p className="rounded-lg border p-4 text-sm text-muted-foreground">Page {pageIdx + 1} is being read…</p>
          )}
          <div className="min-w-0">
            {view === 'rendered' && (
              <div className={`${pane} p-4`}>
                <MarkdownView images={page?.assets ?? {}}>{markdown}</MarkdownView>
              </div>
            )}
            {view === 'markdown' && (
              <pre className={`${pane} bg-muted/40 p-4 font-mono text-xs whitespace-pre-wrap`}>
                {markdown || 'No text found on this page.'}
              </pre>
            )}
            {view === 'json' && (
              <pre className={`${pane} bg-muted/40 p-4 font-mono text-xs`}>{json || 'This page is not finished yet.'}</pre>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
