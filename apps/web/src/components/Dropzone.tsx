import { useRef, useState } from 'react'
import { FileUp } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Props {
  onFile: (file: File) => void
  onSample: () => void
}

export function Dropzone({ onFile, onSample }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  return (
    <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
      <div
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          const f = e.dataTransfer.files[0]
          if (f) onFile(f)
        }}
        className={cn(
          'flex w-full max-w-xl cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-6 py-14 text-center transition-colors outline-none',
          'hover:border-foreground/35 hover:bg-muted/20 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40',
          over ? 'border-foreground/60 bg-muted/40' : 'border-border bg-muted/10',
        )}
      >
        <div className="mb-1 flex size-10 items-center justify-center rounded-lg border bg-background text-muted-foreground shadow-xs">
          <FileUp className="size-4" />
        </div>
        <p className="text-base font-medium">Drop a PDF or image here</p>
        <p className="text-sm text-muted-foreground">Click to choose · PDF, PNG, JPEG, WebP</p>
        <p className="mt-1 max-w-sm text-xs text-muted-foreground/80">
          Runs locally in this tab. Your document stays on your device; model files download once.
        </p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onSample()
          }}
          className="mt-4 text-sm text-foreground underline underline-offset-4 hover:text-foreground/80"
        >
          or try a generated sample page
        </button>
        <input
          ref={input}
          type="file"
          accept="application/pdf,image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) onFile(f)
            e.target.value = ''
          }}
        />
      </div>
    </div>
  )
}
