import type { Requirement } from '@browser-ocr/protocol'

const CHECKS: Record<Requirement, { ok: () => boolean; message: string }> = {
  'wasm-jspi': {
    ok: () => 'Suspending' in WebAssembly,
    message: 'WebAssembly JSPI (JavaScript Promise Integration), available in recent Chrome and Edge',
  },
  webgpu: { ok: () => 'gpu' in navigator, message: 'WebGPU' },
  'cross-origin-isolated': {
    ok: () => globalThis.crossOriginIsolated === true,
    message: 'cross-origin isolation (COOP/COEP headers on the page)',
  },
}

export type RequirementCheck = { ok: true } | { ok: false; missing: Requirement[]; message: string }

export function checkRequirements(reqs: Requirement[]): RequirementCheck {
  const missing = reqs.filter((r) => !CHECKS[r].ok())
  if (!missing.length) return { ok: true }
  return {
    ok: false,
    missing,
    message: `This model needs ${missing.map((r) => CHECKS[r].message).join(' and ')}, which this browser does not provide.`,
  }
}
