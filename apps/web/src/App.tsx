import { useState } from 'react'
import { checkRequirements } from '@browser-ocr/runtime'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dropzone } from '@/components/Dropzone'
import { ModelPicker, defaultVariant } from '@/components/ModelPicker'
import { ResultsView } from '@/components/ResultsView'
import { isSettled, useOcrRun } from '@/hooks/useOcrRun'
import { formatBytes } from '@/lib/format'
import { makeSamplePage } from '@/lib/sample'
import { MODELS } from '@/models'

type Mode = 'single' | 'compare'
interface Pick {
  modelId: string
  variantId: string
}

/** Above this, two variants together are a long first download: warn before starting. */
const HEAVY_BYTES = 150e6

const pickOf = (index: number): Pick => {
  const m = MODELS[index] ?? MODELS[0]
  return { modelId: m.id, variantId: defaultVariant(m) }
}
const find = (p: Pick) => {
  const manifest = MODELS.find((m) => m.id === p.modelId) ?? MODELS[0]
  return { manifest, variantId: manifest.variants.find((v) => v.id === p.variantId)?.id ?? defaultVariant(manifest) }
}

const link = 'underline underline-offset-4 hover:text-foreground'

export default function App() {
  const { run, start, reset } = useOcrRun()
  const [mode, setMode] = useState<Mode>('single')
  const [picks, setPicks] = useState<Record<Mode, Pick[]>>({ single: [pickOf(0)], compare: [pickOf(0), pickOf(1)] })
  const [doc, setDoc] = useState<{ name: string; bytes: Uint8Array }>()
  // compare mode, heavy download: a changed pick waits for an explicit go instead of starting by itself
  const [held, setHeld] = useState(false)

  const configs = picks[mode].map(find)
  const totalBytes = configs.reduce((n, c) => n + (c.manifest.variants.find((v) => v.id === c.variantId)?.downloadBytes ?? 0), 0)
  const heavy = mode === 'compare' && totalBytes > HEAVY_BYTES
  const busy = run.kind === 'active' && !isSettled(run)
  const single = configs[0]
  const requirements = checkRequirements(single.manifest.requirements)

  const go = (cfgs = configs, d = doc) => {
    if (!d) return
    setHeld(false)
    start(cfgs, d.name, d.bytes)
  }
  const open = (name: string, bytes: Uint8Array) => {
    setDoc({ name, bytes })
    setHeld(false)
    start(configs, name, bytes)
  }
  const onFile = async (f: File) => open(f.name, new Uint8Array(await f.arrayBuffer()))
  const onSample = async () => open('sample-page.png', await makeSamplePage())

  // changing a pick re-runs the current document, as the demos do
  const change = (slot: number, modelId: string, variantId: string) => {
    const next = picks[mode].map((p, i) => (i === slot ? { modelId, variantId } : p))
    setPicks({ ...picks, [mode]: next })
    if (!doc || run.kind === 'idle') return
    const cfgs = next.map(find)
    const bytes = cfgs.reduce((n, c) => n + (c.manifest.variants.find((v) => v.id === c.variantId)?.downloadBytes ?? 0), 0)
    if (mode === 'compare' && bytes > HEAVY_BYTES) setHeld(true)
    else go(cfgs)
  }
  const changeMode = (m: Mode) => {
    reset()
    setDoc(undefined)
    setHeld(false)
    setMode(m)
  }
  const newDocument = () => {
    reset()
    setDoc(undefined)
    setHeld(false)
  }

  const models = [...new Map(configs.map((c) => [c.manifest.id, c.manifest])).values()]

  return (
    <div className="mx-auto flex min-h-svh max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">Browser OCR</h1>
          <Tabs value={mode} onValueChange={(v) => changeMode(v as Mode)}>
            <TabsList>
              <TabsTrigger value="single" disabled={busy}>Single</TabsTrigger>
              <TabsTrigger value="compare" disabled={busy}>Compare</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <p className="max-w-2xl text-muted-foreground">
          OCR models running entirely in this tab. Your document is never uploaded; only the model files are
          downloaded, once.
        </p>
      </header>

      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className={mode === 'compare' ? 'grid min-w-0 flex-1 gap-6 lg:grid-cols-2' : 'min-w-0'}>
            {picks[mode].map((p, i) => (
              <ModelPicker
                key={i}
                label={mode === 'compare' ? (i === 0 ? 'Left' : 'Right') : ''}
                modelId={p.modelId}
                variantId={configs[i].variantId}
                disabled={busy}
                onChange={(m, v) => change(i, m, v)}
              />
            ))}
          </div>
          {run.kind !== 'idle' && (
            <Button variant="outline" onClick={newDocument}>
              New document
            </Button>
          )}
        </div>

        {heavy && (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            These two variants download about {formatBytes(totalBytes)} together the first time.
            {held && doc && (
              <>
                {' '}
                <button type="button" className={link} onClick={() => go()}>
                  Run the comparison now
                </button>
              </>
            )}
          </p>
        )}
      </div>

      {mode === 'single' && !requirements.ok && (
        <div className="rounded-2xl border border-destructive/40 p-6">
          <p className="font-medium">{single.manifest.name} can't run in this browser</p>
          <p className="mt-1 text-sm text-muted-foreground">{requirements.message}</p>
        </div>
      )}

      {run.kind === 'idle' && (mode === 'compare' || requirements.ok) && <Dropzone onFile={onFile} onSample={onSample} />}

      {run.kind === 'active' && <ResultsView key={run.id} name={run.name} slots={run.slots} />}

      <footer className="mt-auto pt-6 text-xs text-muted-foreground">
        {models.map((m) => (
          <p key={m.id}>
            {m.name}:{' '}
            <a className={link} href={m.license.url} target="_blank" rel="noreferrer">
              {m.license.name}
            </a>
            {m.license.note && `. ${m.license.note}`}
          </p>
        ))}
      </footer>
    </div>
  )
}
