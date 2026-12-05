// The object python/ortshim.py talks to: runs the Python side's ONNX Runtime calls on ONNX Runtime Web.
import * as ort from 'onnxruntime-web/wasm'

/** Model files by name; filled before `browser_host.init` builds the sessions, cleared afterwards. */
export const modelBytes = new Map<string, Uint8Array>()
const sessions: ort.InferenceSession[] = []
const names: string[] = []

const ARR = {
  float32: Float32Array,
  int64: BigInt64Array,
  int32: Int32Array,
  bool: Uint8Array,
  uint8: Uint8Array,
  int8: Int8Array,
  float64: Float64Array,
} as const
type Dtype = keyof typeof ARR

/** ONNX Runtime Web doesn't expose a model's custom metadata, so read `metadata_props` (ModelProto field 14) directly. */
function onnxMetadata(b: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {}
  const dec = new TextDecoder()
  let i = 0
  const varint = () => {
    let r = 0
    for (let shift = 0; ; shift += 7) {
      const c = b[i++]
      r += (c & 0x7f) * 2 ** shift
      if (!(c & 0x80)) return r
    }
  }
  while (i < b.length) {
    const tag = varint()
    const wire = tag & 7
    if (wire === 0) varint()
    else if (wire === 1) i += 8
    else if (wire === 5) i += 4
    else if (wire === 2) {
      const len = varint()
      if (tag >>> 3 === 14) {
        // StringStringEntryProto { key = 1; value = 2 }
        const e = b.subarray(i, i + len)
        let j = 0
        const f: Record<number, string> = {}
        while (j < e.length) {
          const t = e[j++]
          let l = 0
          for (let shift = 0; ; shift += 7) {
            const c = e[j++]
            l += (c & 0x7f) * 2 ** shift
            if (!(c & 0x80)) break
          }
          f[t >> 3] = dec.decode(e.subarray(j, j + l))
          j += l
        }
        if (f[1] !== undefined) out[f[1]] = f[2] ?? ''
      }
      i += len
    } else break
  }
  return out
}

// the object python/ortshim.py talks to
export function installOrtBridge() {
  ;(globalThis as unknown as Record<string, unknown>).__ortBridge = {
    async create(name: string) {
      const bytes = modelBytes.get(name)
      if (!bytes) throw new Error(`model file not loaded: ${name}`)
      const s = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
      sessions.push(s)
      names.push(name)
      const meta = (s.inputMetadata ?? []) as readonly { name: string; shape?: readonly (number | string)[] }[]
      return {
        id: sessions.length - 1,
        inputs: s.inputNames.map((n) => ({
          name: n,
          type: '',
          shape: (meta.find((m) => m.name === n)?.shape ?? []).map((d) => (typeof d === 'number' ? d : -1)),
        })),
        outputs: s.outputNames,
        metadata: onnxMetadata(bytes),
      }
    },
    async run(id: number, outputNames: string[] | null, feed: { name: string; type: Dtype; dims: number[]; bytes: Uint8Array }[]) {
      const s = sessions[id]
      const inputs: Record<string, ort.Tensor> = {}
      for (const { name, type, dims, bytes } of feed) {
        const data = new ARR[type](bytes.slice().buffer)
        inputs[name] = new ort.Tensor(type, data as never, dims)
      }
      const out = outputNames ? await s.run(inputs, outputNames) : await s.run(inputs)
      return (outputNames ?? s.outputNames).map((n) => {
        const t = out[n]
        const d = t.data as ArrayBufferView
        return { type: t.type, dims: Array.from(t.dims), bytes: new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() }
      })
    },
  }

}
