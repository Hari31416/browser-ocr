import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { copyText } from '@/lib/copy'

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)
  if (!text) return null
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
      onClick={async () => {
        setCopied((await copyText(text)) ? 'ok' : 'fail')
        setTimeout(() => setCopied(null), 1500)
      }}
    >
      {copied === 'ok' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied === 'ok' ? 'Copied' : copied === 'fail' ? 'Copy failed' : 'Copy'}
    </Button>
  )
}
