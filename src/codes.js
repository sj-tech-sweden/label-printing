// Barcodes and QR codes as black areas, so that they are equally sharp on a screen, on paper and on a label.
import JsBarcode from 'jsbarcode'
import QRCode from 'qrcode'
import { LabelPrintError } from './errors.js'

const clean = (value) => String(value ?? '').trim()

// The empty space that a scanner needs on each side of a barcode, in the width of its thinnest bar.
const QUIET_ZONE = 10

/** The bars of a CODE128 barcode with its quiet zones: `{ size, bars: [{ x, width }] }`. */
function barcode(value) {
  const result = {}
  try {
    JsBarcode(result, value, { format: 'CODE128' })
  } catch {
    throw new LabelPrintError('bad-barcode', `"${value}" can't be written as a barcode`, { value })
  }
  const modules = result.encodings.map((part) => part.data).join('')
  const bars = [...modules.matchAll(/1+/g)].map((run) => ({ x: QUIET_ZONE + run.index, width: run[0].length }))
  return { size: modules.length + 2 * QUIET_ZONE, bars }
}

/** Every dark square of a QR code: `{ size, squares: [[x, y]] }`. */
function qrcode(value) {
  let modules
  try {
    modules = QRCode.create(value, { errorCorrectionLevel: 'M' }).modules
  } catch {
    throw new LabelPrintError('bad-qrcode', `${value.length} characters are too many for a QR code`, { value })
  }
  const { size, data } = modules
  const squares = []
  data.forEach((dark, index) => dark && squares.push([index % size, Math.floor(index / size)]))
  return { size, squares }
}

/** How many of its thinnest bars a barcode is wide, with its quiet zones. */
export const barcodeModules = (value) => barcode(clean(value)).size
/** How many squares a QR code has on each side. */
export const qrModules = (value) => qrcode(clean(value)).size

const svg = (width, height, box, path) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${box}" preserveAspectRatio="none" shape-rendering="crispEdges"><path fill="#000" d="${path}"/></svg>`

/** A barcode that fills its box, with the empty space that a scanner needs at its sides. Empty for an empty value. `width` and `height` are any CSS length. */
export function barcodeSvg(value, width = '100%', height = '100%') {
  const text = clean(value)
  if (!text) return ''
  const { size, bars } = barcode(text)
  return svg(width, height, `0 0 ${size} 1`, bars.map((bar) => `M${bar.x} 0h${bar.width}v1h-${bar.width}z`).join(''))
}

/** A square QR code. Empty for an empty value. `size` is any CSS length. */
export function qrSvg(value, size = '100%') {
  const text = clean(value)
  if (!text) return ''
  const code = qrcode(text)
  return svg(size, size, `0 0 ${code.size} ${code.size}`, code.squares.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join(''))
}

// Edges go on whole dots: a grey edge would be printed as scattered dots. In a small code, where that would change
// the widths too much for a scanner, the grey edges are kept.
const MIN_DOTS_TO_ROUND = 2

function fill(ctx, step, left, top, right, bottom) {
  const edge = step < MIN_DOTS_TO_ROUND ? (value) => value : Math.round
  ctx.fillRect(edge(left), edge(top), edge(right) - edge(left), edge(bottom) - edge(top))
}

export function drawBarcode(ctx, value, x, y, width, height) {
  const text = clean(value)
  if (!text) return
  const { size, bars } = barcode(text)
  const step = width / size
  for (const bar of bars) fill(ctx, step, x + bar.x * step, y, x + (bar.x + bar.width) * step, y + height)
}

export function drawQr(ctx, value, x, y, width, height) {
  const text = clean(value)
  if (!text) return
  const { size, squares } = qrcode(text)
  const side = Math.min(width, height)
  const step = side / size
  const left = x + (width - side) / 2
  const top = y + (height - side) / 2
  for (const [col, row] of squares) {
    fill(ctx, step, left + col * step, top + row * step, left + (col + 1) * step, top + (row + 1) * step)
  }
}
