/**
 * Tesseract variants. Only English for now; `LANG` and the traineddata URL are the only language-specific bits,
 * so more languages mean more profiles (or a language field) without touching the worker.
 */
export type Profile = 'fast' | 'best'

export const LANG = 'eng'

const TESSDATA_TAG = '4.1.0'

/** Core (wasm in a script) plus tesseract.js' worker script, shipped with the app: first-run download size. */
const RUNTIME_BYTES = 3.9e6 + 0.11e6

export const PROFILES: Record<Profile, { repo: string; traineddataBytes: number }> = {
  fast: { repo: 'tessdata_fast', traineddataBytes: 4_113_088 },
  best: { repo: 'tessdata_best', traineddataBytes: 15_400_601 },
}

export const isProfile = (id: string): id is Profile => id in PROFILES

export const profileBytes = (p: Profile) => PROFILES[p].traineddataBytes + RUNTIME_BYTES

/** tesseract.js fetches `<langPath>/<lang>.traineddata` (plain, not gzipped) from here. */
export const langPath = (p: Profile) => `https://raw.githubusercontent.com/tesseract-ocr/${PROFILES[p].repo}/${TESSDATA_TAG}`

/** tesseract.js keeps downloaded traineddata in IndexedDB under `<cachePath>/<lang>.traineddata`. */
export const cachePath = (p: Profile) => `${PROFILES[p].repo}-${TESSDATA_TAG}`
