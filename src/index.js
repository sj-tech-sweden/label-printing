export { connect, disconnect, isConnected, isSupported, onDisconnect, readStatus } from './printer.js'
export { pageHtml, printCalibration, printDesign, printImages, printOnPaper } from './print.js'
export {
  PRESETS,
  convertDesign,
  createDesign,
  createElement,
  designSize,
  getPreset,
  labelRolls,
  normalizeElement,
  unprintableMm,
} from './design.js'
export { checkItems } from './check.js'
export { fitDesign } from './fit.js'
export { checkLabels, isInMm, labelPages } from './layout.js'
export { readyDesigns } from './ready.js'
export { pageSvg } from './render.js'
export { fieldsIn } from './text.js'
export { barcodeSvg, qrSvg } from './codes.js'
export { LabelPrintError } from './errors.js'
