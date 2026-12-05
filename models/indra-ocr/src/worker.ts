// Runs the unmodified Indra OCR Python package in Pyodide. Python calls ONNX Runtime synchronously; the
// `onnxruntime` module it sees is a shim (python/ortshim.py) that hands each call to ONNX Runtime Web.
import { loadPyodide, type PyodideInterface } from 'pyodide'
import * as ort from 'onnxruntime-web/wasm'
import { OcrError, type AssetSpec, type OcrAdapter, type PageInput } from '@browser-ocr/protocol'
import { serveOcrWorker } from '@browser-ocr/runtime/worker'
import pkg from '../package.json' with { type: 'json' }
import { installOrtBridge, modelBytes } from './ort-bridge.ts'
import { toPage, type IndraPage } from './map.ts'
import { PROFILES, files, isProfile } from './profiles.ts'

// resolved relative to this package, so it works whichever app bundles the model
const sources = import.meta.glob('../python/**/*.py', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>

const HF = 'https://huggingface.co/datalab-to/indra-ocr/resolve/v1.2.0/'
const CACHE = 'indra-ocr-1.2.0-models'

let py: PyodideInterface | undefined

const adapter: OcrAdapter = {
  async load(variantId, ctx) {
    if (!isProfile(variantId)) throw new OcrError('internal', `Unknown variant "${variantId}"`)
    const profile = PROFILES[variantId]

    ctx.progress('runtime', 'Starting the Python runtime…')
    installOrtBridge()
    ort.env.wasm.numThreads = 1 // multi-threading needs cross-origin isolation, which static hosting can't set
    ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${pkg.dependencies['onnxruntime-web']}/dist/`
    const pyodide = await loadPyodide({
      indexURL: `https://cdn.jsdelivr.net/pyodide/v${pkg.dependencies.pyodide}/full/`,
    })
    ctx.progress('runtime', 'Loading numpy and OpenCV…')
    await pyodide.loadPackage(['numpy', 'opencv-python'])
    // only true inside a suspendable call, hence runPythonAsync, and only on engines with JSPI
    const canSuspend = await pyodide.runPythonAsync('from pyodide.ffi import can_run_sync; can_run_sync()')
    if (!canSuspend)
      throw new OcrError(
        'unsupported-browser',
        'This browser lacks WebAssembly JSPI (stack switching), which Indra needs to call ONNX Runtime from Python. Use a recent Chrome or Edge.',
      )

    for (const [path, code] of Object.entries(sources)) {
      const dest = '/home/pyodide/' + path.replace('../python/', '')
      pyodide.FS.mkdirTree(dest.slice(0, dest.lastIndexOf('/')))
      pyodide.FS.writeFile(dest, code)
    }
    pyodide.runPython("import sys; sys.path.insert(0, '/home/pyodide')")

    const specs: AssetSpec[] = profile.files.map((name) => ({ name, url: HF + name, ...files[name] }))
    const downloaded = await ctx.fetchAssets(CACHE, specs)
    ctx.progress('prepare', 'Preparing models…')
    pyodide.FS.mkdirTree('/models')
    for (const [name, data] of downloaded) {
      if (name.endsWith('.onnx')) {
        modelBytes.set(name, data) // ONNX Runtime Web reads these straight from JS memory
        pyodide.FS.writeFile('/models/' + name, new Uint8Array(0)) // python only checks that the file exists
      } else pyodide.FS.writeFile('/models/' + name, data)
    }

    py = pyodide
    await pyodide.runPythonAsync(`import browser_host; browser_host.init(${profile.math ? 'True' : 'False'})`)
    modelBytes.clear() // every session is built now; free the copies
  },

  async recognizePage(input: PageInput, ctx) {
    if (!py) throw new OcrError('internal', 'Models are not loaded')
    ctx.progress('recognize', 'Reading page…')
    py.globals.set('page_buf', input.pixels)
    const json = (await py.runPythonAsync(
      `browser_host.read_page(page_buf, ${input.height}, ${input.width})`,
    )) as string
    return toPage(input.index, input.width, input.height, JSON.parse(json) as IndraPage)
  },
}

serveOcrWorker(adapter)
