import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

export function ProgressBar({ fraction, className }: { fraction: number | null; className?: string }) {
  return (
    <div
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}
      role="progressbar"
      aria-valuenow={fraction == null ? undefined : Math.round(fraction * 100)}
    >
      {fraction == null ? (
        <div className="h-full w-1/3 animate-[indeterminate_1.2s_ease-in-out_infinite] rounded-full bg-foreground/70" />
      ) : (
        <div
          className="h-full rounded-full bg-foreground transition-[width] duration-300"
          style={{ width: `${fraction * 100}%` }}
        />
      )}
    </div>
  )
}

export function Elapsed({ since }: { since: number }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const update = () => setElapsed(Math.max(0, (performance.now() - since) / 1000))
    update()
    const t = setInterval(update, 200)
    return () => clearInterval(t)
  }, [since])
  return <span className="tabular-nums">{elapsed.toFixed(1)}s</span>
}
