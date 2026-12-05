import { useState } from 'react'
import { FilePlus2 } from 'lucide-react'
import { checkRequirements } from '@browser-ocr/runtime'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BrandMark } from '@/components/BrandMark'
import { Dropzone } from '@/components/Dropzone'
import { ModelPicker } from '@/components/ModelPicker'
import { ResultsView } from '@/components/ResultsView'
import { ThemeToggle } from '@/components/ThemeToggle'
import { isSettled, useOcrRun } from '@/hooks/useOcrRun'
import { defaultVariant, formatBytes } from '@/lib/format'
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
  const [dragOver, setDragOver] = useState(false)

  const configs = picks[mode].map(find)
  const totalBytes = configs.reduce(
    (n, c) => n + (c.manifest.variants.find((v) => v.id === c.variantId)?.downloadBytes ?? 0),
    0,
  )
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

  // changing a pick re-runs the current document
  const change = (slot: number, modelId: string, variantId: string) => {
    const next = picks[mode].map((p, i) => (i === slot ? { modelId, variantId } : p))
    setPicks({ ...picks, [mode]: next })
    if (!doc || run.kind === 'idle') return
    const cfgs = next.map(find)
    const bytes = cfgs.reduce(
      (n, c) => n + (c.manifest.variants.find((v) => v.id === c.variantId)?.downloadBytes ?? 0),
      0,
    )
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
  const compareUnsupported =
    mode === 'compare' && run.kind === 'idle'
      ? configs
          .map((c) => ({ name: c.manifest.name, req: checkRequirements(c.manifest.requirements) }))
          .filter((x) => !x.req.ok)
      : []

  const heavyBanner = heavy ? (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-amber-500/10 px-4 py-1.5 text-xs text-amber-800 dark:text-amber-300">
      <span>These two variants download about {formatBytes(totalBytes)} together the first time.</span>
      {held && doc && (
        <button type="button" className="font-medium underline underline-offset-4 hover:opacity-80" onClick={() => go()}>
          Run the comparison now
        </button>
      )}
    </div>
  ) : null

  return (
    <div
      className="relative flex min-h-svh flex-col bg-background lg:h-dvh lg:overflow-hidden"
      onDragOver={(e) => {
        if (run.kind === 'active' && !busy && e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragOver(true)
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false)
      }}
      onDrop={(e) => {
        if (run.kind === 'active' && !busy && e.dataTransfer.files[0]) {
          e.preventDefault()
          setDragOver(false)
          void onFile(e.dataTransfer.files[0])
        } else {
          setDragOver(false)
        }
      }}
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-background px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="flex items-center gap-2 text-base font-semibold tracking-tight whitespace-nowrap">
            <BrandMark className="size-5 shrink-0" />
            <span>Browser OCR</span>
          </h1>

          <Tabs value={mode} onValueChange={(v) => changeMode(v as Mode)}>
            <TabsList className="h-7">
              <TabsTrigger value="single" disabled={busy} className="px-2.5 text-xs">
                Single
              </TabsTrigger>
              <TabsTrigger value="compare" disabled={busy} className="px-2.5 text-xs">
                Compare
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {mode === 'single' && (
            <ModelPicker
              label=""
              modelId={picks.single[0].modelId}
              variantId={configs[0].variantId}
              disabled={busy}
              onChange={(m, v) => change(0, m, v)}
            />
          )}
        </div>

        <div className="flex min-w-0 items-center gap-2.5">
          {run.kind === 'active' && (
            <>
              <span className="max-w-44 truncate text-xs text-muted-foreground sm:max-w-64" title={run.name}>
                {run.name}
              </span>
              <Button variant="outline" size="sm" onClick={newDocument}>
                <FilePlus2 className="size-3.5" />
                New document
              </Button>
            </>
          )}
          <ThemeToggle />
        </div>
      </header>

      {mode === 'compare' && run.kind === 'idle' && (
        <div className="grid shrink-0 grid-cols-1 divide-y border-b bg-muted/20 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          {picks.compare.map((p, i) => (
            <div key={i} className="flex items-center gap-2.5 px-3 py-2 sm:px-4">
              <span className="text-xs font-medium text-muted-foreground">{i === 0 ? 'Left' : 'Right'}</span>
              <ModelPicker
                label={i === 0 ? 'Left' : 'Right'}
                modelId={p.modelId}
                variantId={configs[i].variantId}
                disabled={busy}
                onChange={(m, v) => change(i, m, v)}
              />
            </div>
          ))}
        </div>
      )}

      {run.kind === 'idle' && heavyBanner}

      {compareUnsupported.length > 0 && (
        <div className="shrink-0 border-b border-destructive/30 bg-destructive/5 px-4 py-2 text-xs text-destructive">
          {compareUnsupported.map((x) => (
            <p key={x.name}>
              {x.name} can&apos;t run in this browser: {!x.req.ok && x.req.message}
            </p>
          ))}
        </div>
      )}

      {run.kind === 'idle' && mode === 'single' && !requirements.ok && (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md rounded-xl border border-destructive/40 bg-destructive/5 p-6">
            <p className="font-medium">{single.manifest.name} can&apos;t run in this browser</p>
            <p className="mt-1.5 text-sm text-muted-foreground">{requirements.message}</p>
          </div>
        </div>
      )}

      {run.kind === 'idle' && (mode === 'compare' || requirements.ok) && <Dropzone onFile={onFile} onSample={onSample} />}

      {run.kind === 'active' && (
        <ResultsView
          key={run.id}
          slots={run.slots}
          picks={mode === 'compare' ? picks.compare : undefined}
          busy={busy}
          onPickChange={mode === 'compare' ? change : undefined}
          banner={heavyBanner}
        />
      )}

      {run.kind === 'idle' && (
        <footer className="shrink-0 border-t px-4 py-2.5 text-xs text-muted-foreground">
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {models.map((m) => (
              <p key={m.id}>
                {m.name}:{' '}
                <a className={link} href={m.license.url} target="_blank" rel="noreferrer">
                  {m.license.name}
                </a>
                {m.license.note && `. ${m.license.note}`}
              </p>
            ))}
          </div>
        </footer>
      )}

      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-xs">
          <div className="rounded-xl border border-dashed border-foreground/50 bg-background px-8 py-6 text-sm font-medium shadow-lg">
            Drop to open document
          </div>
        </div>
      )}
    </div>
  )
}
