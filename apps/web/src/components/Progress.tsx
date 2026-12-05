import { useEffect, useState } from 'react'

export function ProgressBar({ fraction }: { fraction: number | null }) {
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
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
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 200)
    return () => clearInterval(t)
  }, [])
  return <>{((performance.now() - since) / 1000).toFixed(1)}s</>
}
