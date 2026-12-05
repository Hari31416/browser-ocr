import type { ModelManifest } from '@browser-ocr/protocol'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { variantLabel } from '@/lib/format'
import { MODELS } from '@/models'

export const defaultVariant = (m: ModelManifest) => (m.variants.find((v) => v.default) ?? m.variants[0]).id

const link = 'underline underline-offset-4 hover:text-foreground'

interface Props {
  modelId: string
  variantId: string
  disabled: boolean
  label: string
  onChange: (modelId: string, variantId: string) => void
}

/** Model + variant selects, with the model's description and links underneath. */
export function ModelPicker({ modelId, variantId, disabled, label, onChange }: Props) {
  const model = MODELS.find((m) => m.id === modelId) ?? MODELS[0]
  const variant = model.variants.find((v) => v.id === variantId) ?? model.variants[0]
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Select value={model.id} onValueChange={(id) => id && onChange(id, defaultVariant(MODELS.find((m) => m.id === id) ?? model))}>
          <SelectTrigger className="w-48" disabled={disabled} aria-label={label ? `${label} model` : 'Model'}>
            <SelectValue>{model.name}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {MODELS.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {/* keyed: the select otherwise reports a stale value when its items are replaced by another model's */}
        <Select key={model.id} value={variant.id} onValueChange={(v) => v && onChange(model.id, v)}>
          <SelectTrigger className="w-72 max-w-full" disabled={disabled} aria-label={label ? `${label} variant` : 'Variant'}>
            <SelectValue>{variantLabel(variant)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {model.variants.map((v) => (
              <SelectItem key={v.id} value={v.id}>
                <div className="flex flex-col">
                  <span>{variantLabel(v)}</span>
                  <span className="text-xs text-muted-foreground">{v.hint}</span>
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p className="max-w-3xl text-sm text-muted-foreground">
        {model.description}{' '}
        {model.links.map((l, i) => (
          <span key={l.url}>
            {i > 0 && ' · '}
            <a className={link} href={l.url} target="_blank" rel="noreferrer">
              {l.label}
            </a>
          </span>
        ))}
      </p>
    </div>
  )
}
