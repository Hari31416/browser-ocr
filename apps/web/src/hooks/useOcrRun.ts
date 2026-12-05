import { useCallback, useRef, useState } from 'react'
import type { ModelManifest, OcrPage } from '@browser-ocr/protocol'
import { Comparison, OcrEngine } from '@browser-ocr/runtime'

export interface SlotConfig {
  manifest: ModelManifest
  variantId: string
}

/** One model + variant working on the document (single mode has one slot, compare mode two). */
export interface SlotRun extends SlotConfig {
  phase: 'loading' | 'running' | 'done' | 'error'
  status: string
  fraction: number | null
  /** finished pages by 0-based index */
  pages: Record<number, OcrPage>
  /** known up front for page-mode models, else once the slot is done */
  pageCount?: number
  /** streamed text of pages still in progress */
  deltas: Record<number, string>
  since: number
  ms?: number
  error?: string
}

export type Run = { kind: 'idle' } | { kind: 'active'; id: number; name: string; slots: SlotRun[] }

export const slotPageCount = (s: SlotRun) => s.pageCount ?? Object.keys(s.pages).length
export const isSettled = (run: Run) =>
  run.kind === 'active' && run.slots.every((s) => s.phase === 'done' || s.phase === 'error')

/**
 * Runs a document through one or more slots in parallel and keeps their live state: pages show up as they
 * finish, errors stay per slot. Starting a new run or `reset` cancels the previous one.
 */
export function useOcrRun() {
  const [run, setRun] = useState<Run>({ kind: 'idle' })
  const engines = useRef<OcrEngine[]>([])
  const current = useRef<{ token: number; comparison?: Comparison }>({ token: 0 })

  const cancel = () => {
    current.current.token++ // late events from the old run are dropped
    current.current.comparison?.dispose()
    current.current.comparison = undefined
  }

  const start = useCallback((configs: SlotConfig[], name: string, bytes: Uint8Array) => {
    cancel()
    const token = current.current.token
    // keep a loaded engine when the same model is picked again, so only a variant switch reloads
    const slots = configs.map((c, i) => {
      if (engines.current[i]?.manifest.id !== c.manifest.id) {
        engines.current[i]?.dispose()
        engines.current[i] = new OcrEngine(c.manifest)
      }
      return { engine: engines.current[i], variantId: c.variantId }
    })
    engines.current.splice(configs.length).forEach((e) => e.dispose())

    const since = performance.now()
    setRun({
      kind: 'active',
      id: token,
      name,
      slots: configs.map((c) => ({ ...c, phase: 'loading', status: 'Starting…', fraction: null, pages: {}, deltas: {}, since })),
    })
    const patch = (i: number, f: (s: SlotRun) => Partial<SlotRun>) =>
      current.current.token === token &&
      setRun((r) => (r.kind === 'active' ? { ...r, slots: r.slots.map((s, j) => (j === i ? { ...s, ...f(s) } : s)) } : r))

    const comparison = new Comparison(slots)
    current.current.comparison = comparison
    void comparison.run({ name, bytes }, (i) => ({
      onProgress: ({ text, fraction }) => patch(i, () => ({ status: text, fraction })),
      onLoaded: () => patch(i, () => ({ phase: 'running', since: performance.now() })),
      onPageCount: (pageCount) => patch(i, () => ({ pageCount })),
      onPage: (page) =>
        patch(i, (s) => {
          const { [page.index]: _, ...deltas } = s.deltas
          return { pages: { ...s.pages, [page.index]: page }, deltas }
        }),
      onDelta: (index, text) => patch(i, (s) => ({ deltas: { ...s.deltas, [index]: (s.deltas[index] ?? '') + text } })),
      onFinish: (pages, ms) =>
        patch(i, (s) => ({
          phase: 'done',
          ms,
          pageCount: pages.length,
          pages: Object.fromEntries([...Object.entries(s.pages), ...pages.map((p) => [p.index, p])]),
        })),
      onError: (err) => {
        if (current.current.token !== token) return
        console.error(err)
        patch(i, () => ({ phase: 'error', error: err.message }))
      },
    }))
  }, [])

  const reset = useCallback(() => {
    cancel()
    setRun({ kind: 'idle' })
  }, [])

  return { run, start, reset }
}
