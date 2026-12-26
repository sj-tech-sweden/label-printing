// Turns an image into the bytes a Brother printer prints.
//
// Newer models get the bytes of @thermal-label/brother-ql-core as they are. The oldest QL models need
// other bytes, which are built here. Both apps used to patch the library for that. The patches also
// changed what the newer models got, so there they are left out.
import {
  ROTATE_DIRECTION,
  STATUS_REQUEST,
  buildInitialize,
  buildInvalidate,
  encodeJobForEngine,
  flipHorizontal,
  pickRotation,
  renderImage,
  renderMultiPlaneImage,
} from '@thermal-label/brother-ql-core'

// Always in raster mode: they refuse the "mode setting" command (ESC i a) and don't take compressed rows.
const OLD_MODELS = new Set(['QL_500', 'QL_550', 'QL_560', 'QL_570', 'QL_700'])

export const isOldModel = (device) => OLD_MODELS.has(device?.key)

const FEED_MARGIN_DOTS = 35

/**
 * @param {{ data: Uint8Array|Uint8ClampedArray, width: number, height: number }} image RGBA pixels
 * @param {object} media A roll from the media table of the library
 * @param {object} device A printer from the device table of the library
 * @param {{ cut?: boolean, rotate?: 0|90|180|270 }} [options]
 * @returns {Uint8Array}
 */
export function encodeLabel(image, media, device, { cut = true, rotate } = {}) {
  const engine = device.engines[0]
  const turn = pickRotation(image, media, ROTATE_DIRECTION, rotate)
  const roll = fillHead(media, engine)
  if (isOldModel(device)) return encodeOldModel(renderImage(image, { dither: true, rotate: turn }), roll, cut)

  const options = { compress: true, autoCut: cut, cutAtEnd: cut }
  // The first dot of a row is at the right of the label, so the image is mirrored.
  if (roll.palette) {
    const { black, red } = renderMultiPlaneImage(image, { palette: roll.palette, rotate: turn })
    const page = { bitmap: flipHorizontal(black), redBitmap: flipHorizontal(red), media: roll, options }
    return encodeJobForEngine([page], {}, engine, device.name)
  }
  const bitmap = flipHorizontal(renderImage(image, { dither: true, rotate: turn }))
  return encodeJobForEngine([{ bitmap, media: roll, options }], {}, engine, device.name)
}

// Every row must be as wide as the print head, or the printer answers "System error". The margins of
// some die-cut rolls (such as DK-11218) add up to less. The left one is where the label is, so the rest
// goes to the right.
function fillHead(media, engine) {
  if (media.type !== 'die-cut' || !engine.headDots) return media
  const left = media.leftMarginPins || 0
  const right = engine.headDots - media.printableDots - left
  return right > (media.rightMarginPins || 0) ? { ...media, leftMarginPins: left, rightMarginPins: right } : media
}

function encodeOldModel(bitmap, media, cut) {
  const dieCut = media.type === 'die-cut'
  const rows = dieCut ? media.dieCutMaskedAreaDots : bitmap.heightPx
  if (bitmap.heightPx > rows) throw new Error(`The image has ${bitmap.heightPx} rows, but ${media.name} has room for ${rows}`)
  const above = Math.floor((rows - bitmap.heightPx) / 2)
  const margin = dieCut ? 0 : FEED_MARGIN_DOTS
  const rowBytes = Math.ceil((media.leftMarginPins + media.printableDots + media.rightMarginPins) / 8)

  const chunks = [
    buildInvalidate(),
    buildInitialize(),
    STATUS_REQUEST,
    // Print information. 0x8E and not 0xCE, which makes these models stop with "System error".
    [0x1b, 0x69, 0x7a, 0x8e, dieCut ? 0x0b : 0x0a, media.widthMm, media.heightMm ?? 0, rows & 0xff, rows >> 8, 0, 0, 0, 0],
    [0x1b, 0x69, 0x4d, cut ? 0x40 : 0], // cut by itself
    [0x1b, 0x69, 0x41, 1], // after each label
    [0x1b, 0x69, 0x4b, cut ? 0x08 : 0], // and at the end
    [0x1b, 0x69, 0x64, margin & 0xff, margin >> 8],
  ]
  for (let row = 0; row < rows; row += 1) {
    const line = new Uint8Array(3 + rowBytes)
    line.set([0x67, 0, rowBytes])
    // These models print the last row first.
    copyRow(bitmap, bitmap.heightPx - 1 - (row - above), line.subarray(3), media.leftMarginPins)
    chunks.push(line)
  }
  chunks.push([0x1a]) // print

  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}

function copyRow(bitmap, row, target, left) {
  if (row < 0 || row >= bitmap.heightPx) return
  const start = row * Math.ceil(bitmap.widthPx / 8)
  for (let x = 0; x < bitmap.widthPx; x += 1) {
    if (!(bitmap.data[start + (x >> 3)] & (0x80 >> (x & 7)))) continue
    const pin = left + x
    if (pin >> 3 < target.length) target[pin >> 3] |= 0x80 >> (pin & 7)
  }
}
