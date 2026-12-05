import assets from './assets.json'

export type Profile = 'quick' | 'standard' | 'full'

export const files = assets as Record<string, { size: number; sha256: string }>

// Every model beyond det/rec/order is optional: Indra checks which files exist and uses what it finds.
const QUICK = ['det.onnx', 'rec.onnx', 'order.onnx', 'orient.onnx', 'rotcls.onnx', 'meta.json']
const TABLES = ['tsr_rel.onnx', 'tsr_split.onnx', 'tsr_refine.onnx', 'table_verify.json', 'lm.npz']
const MATH = [
  'mathcls.onnx',
  'math_enc.onnx',
  'math_dec_init.onnx',
  'math_dec_step_kv.onnx',
  'math_meta.json',
  'math_accept.json',
  'math_gate.json',
  'math_span_img.onnx',
  'math_span_img.json',
]
const SCRIPTS = [
  'script.onnx',
  'rec_cjk.onnx',
  'rec_rtl.onnx',
  'rec_world.onnx',
  'lm_cjk.npz',
  'lm_world.npz',
  'rec_hw.onnx',
  'hw.onnx',
]

export const PROFILES: Record<Profile, { files: string[]; math: boolean }> = {
  quick: { files: QUICK, math: false },
  standard: { files: [...QUICK, ...TABLES, ...MATH], math: true },
  full: { files: [...QUICK, ...TABLES, ...MATH, ...SCRIPTS], math: true },
}

export const isProfile = (id: string): id is Profile => id in PROFILES

export const profileBytes = (p: Profile) => PROFILES[p].files.reduce((n, f) => n + files[f].size, 0)
