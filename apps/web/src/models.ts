import type { ModelManifest } from '@browser-ocr/protocol'
import { manifest as ocriaNano1 } from '@browser-ocr/model-ocria-nano-1'
import { manifest as indraOcr } from '@browser-ocr/model-indra-ocr'
import { manifest as tesseract } from '@browser-ocr/model-tesseract'

/** Every model the app offers. Adding a model = importing its manifest here. */
export const MODELS: ModelManifest[] = [ocriaNano1, indraOcr, tesseract]
