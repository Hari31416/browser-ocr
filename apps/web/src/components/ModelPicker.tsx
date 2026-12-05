import { Info } from 'lucide-react'
import { checkRequirements } from '@browser-ocr/runtime'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { defaultVariant, variantLabel } from '@/lib/format'
import { MODELS } from '@/models'

const link = 'underline underline-offset-4 hover:text-foreground'

interface Props {
  modelId: string
  variantId: string
  disabled: boolean
  label: string
  onChange: (modelId: string, variantId: string) => void
}

/** Compact model + variant selects with an info popover for description, links and license. */
export function ModelPicker({ modelId, variantId, disabled, label, onChange }: Props) {
  const model = MODELS.find((m) => m.id === modelId) ?? MODELS[0]
  const variant = model.variants.find((v) => v.id === variantId) ?? model.variants[0]
  const reqs = checkRequirements(model.requirements)

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Select
        value={model.id}
        onValueChange={(id) => id && onChange(id, defaultVariant(MODELS.find((m) => m.id === id) ?? model))}
      >
        <SelectTrigger
          size="sm"
          className="min-w-0 max-w-44"
          disabled={disabled}
          aria-label={label ? `${label} model` : 'Model'}
        >
          <SelectValue className="truncate">{model.name}</SelectValue>
        </SelectTrigger>
        <SelectContent align="start">
          {MODELS.map((m) => {
            const ok = checkRequirements(m.requirements).ok
            return (
              <SelectItem key={m.id} value={m.id}>
                <div className="flex flex-col">
                  <span>{m.name}</span>
                  {!ok && <span className="text-xs text-muted-foreground">Unsupported in this browser</span>}
                </div>
              </SelectItem>
            )
          })}
        </SelectContent>
      </Select>

      {/* keyed: the select otherwise reports a stale value when its items are replaced by another model's */}
      <Select key={model.id} value={variant.id} onValueChange={(v) => v && onChange(model.id, v)}>
        <SelectTrigger
          size="sm"
          className="min-w-0 max-w-52 sm:max-w-68"
          disabled={disabled}
          aria-label={label ? `${label} variant` : 'Variant'}
        >
          <SelectValue className="truncate">{variantLabel(variant)}</SelectValue>
        </SelectTrigger>
        <SelectContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
          {model.variants.map((v) => (
            <SelectItem key={v.id} value={v.id}>
              <div className="flex flex-col">
                <span>{variantLabel(v)}</span>
                <span className="text-xs text-muted-foreground whitespace-normal">{v.hint}</span>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Popover>
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-muted-foreground hover:text-foreground"
              aria-label={label ? `${label} model info` : 'Model info'}
            />
          }
        >
          <Info />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-96 space-y-2.5 text-xs leading-relaxed">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-foreground">{model.name}</span>
            <span className="text-muted-foreground">
              {model.input.mode === 'document' ? 'PDF & images' : `Page raster · ${model.input.pdfDpi} dpi`}
            </span>
          </div>
          <p className="text-muted-foreground">{model.description}</p>
          {!reqs.ok && <p className="font-medium text-destructive">{reqs.message}</p>}
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-muted-foreground">
            {model.links.map((l, i) => (
              <span key={l.url} className="inline-flex items-center gap-1.5">
                {i > 0 && <span aria-hidden="true">·</span>}
                <a className={link} href={l.url} target="_blank" rel="noreferrer">
                  {l.label}
                </a>
              </span>
            ))}
          </div>
          <p className="border-t pt-2 text-muted-foreground">
            License:{' '}
            <a className={link} href={model.license.url} target="_blank" rel="noreferrer">
              {model.license.name}
            </a>
            {model.license.note && `. ${model.license.note}`}
          </p>
        </PopoverContent>
      </Popover>
    </div>
  )
}
