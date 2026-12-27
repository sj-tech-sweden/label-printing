// A label design. The app saves it, and says what each element shows. There are two kinds: the one in mm that
// `createDesign` makes, and the older one with elements on a canvas.
import { isInMm } from './layout.js'
import { DEVICES, MEDIA } from '@thermal-label/brother-ql-core'
import { continuousMedia, layOut, mediaForSize } from './media.js'

/**
 * @typedef {object} LabelElement
 * @property {string} id
 * @property {'field'|'text'|'barcode'|'qrcode'|'logo'} kind
 * @property {string} source What a field, a code or a logo shows. The app decides what it means.
 * @property {string} text What a `text` shows
 * @property {number} x
 * @property {number} y
 * @property {number} w
 * @property {number} h
 * @property {number} fontSize
 *
 * @typedef {object} LabelDesign
 * @property {LabelElement[]} elements Placed in the units of `canvas`
 * @property {{ width: number, height: number }} canvas
 * @property {number} widthMm The size of the label
 * @property {number} heightMm
 *
 * @typedef {object} MmElement An element of a design in mm
 * @property {string} id
 * @property {'text'|'barcode'|'qrcode'|'logo'|'picture'|'line'|'box'|'repeat'} kind
 * @property {number} x
 * @property {number} y
 * @property {number} w
 * @property {number} h
 * @property {0|90|180|270} rotate How far its content is turned in the box, clockwise
 * @property {string} [text] What a text or a code shows. `{key}` is a field. A text may have line breaks.
 * @property {number} [size] The size of a text
 * @property {boolean} [bold]
 * @property {'left'|'center'|'right'} [align]
 * @property {'top'|'middle'|'bottom'} [valign]
 * @property {boolean} [fit] Shrink a long text
 * @property {number} [lines] The most lines a text may have. It always has those that begin with a line break.
 * @property {boolean} [invert] White letters on black, which fills the box of the text
 * @property {string} [src] A `picture`, as `data:image/…`: the design holds the picture itself
 * @property {boolean} [photo] Print the shades of a picture as small dots. Without it, it is only black and white.
 * @property {number} [stroke] How thick the frame of a `box` is
 * @property {boolean} [fill] A `box` that is all black
 * @property {number} [radius] How round the corners of a `box` are
 * @property {string} [source] Which logo, or what a repeating part is repeated for. The app decides what it means.
 * @property {'right'|'down'} [direction] Where the next repeated part goes
 * @property {boolean} [line] Lines around the repeated parts
 * @property {boolean} [onlyUsed] For the app: leave out the items that are not in use
 * @property {MmElement[]} [elements] What is in a repeated part, measured from its corner
 *
 * @typedef {object} MmDesign
 * @property {2} version
 * @property {number} widthMm
 * @property {number} heightMm
 * @property {''|'width'|'height'} grow The side that is as long as it needs to be, on a continuous roll. Its size
 *   above is the shortest it gets.
 * @property {MmElement[]} elements
 */

// A sheet of labels has them in the middle of the paper.
function a4(cols, rows, labelW, labelH, gapX = 0) {
  const margin = (paper, used) => Math.round((paper - used) * 50) / 100
  return {
    key: `a4-${cols}x${rows}`,
    mode: 'grid',
    pageW: 210,
    pageH: 297,
    cols,
    rows,
    labelW,
    labelH,
    gapX,
    gapY: 0,
    marginX: margin(210, cols * labelW + (cols - 1) * gapX),
    marginY: margin(297, rows * labelH),
  }
}

/** Sizes to choose from. `grid` is a sheet with many labels. */
export const PRESETS = Object.freeze({
  '62x29': { key: '62x29', mode: 'single', labelW: 62, labelH: 29 },
  '62x100': { key: '62x100', mode: 'single', labelW: 62, labelH: 100 },
  '50x25': { key: '50x25', mode: 'single', labelW: 50, labelH: 25 },
  // Avery L7159, L7160, L7651, L7162, L7163 and L7165, and other brands with the same sizes
  'a4-3x8': a4(3, 8, 63.5, 33.9, 2.5),
  'a4-3x7': a4(3, 7, 63.5, 38.1, 2.5),
  'a4-5x13': a4(5, 13, 38.1, 21.2, 2.5),
  'a4-2x8': a4(2, 8, 99.1, 33.9, 2.5),
  'a4-2x7': a4(2, 7, 99.1, 38.1, 2.5),
  'a4-2x4': a4(2, 4, 99.1, 67.7, 2.5),
})

/** The preset with this key. A key such as `38x90` is a label of that size in mm. */
export function getPreset(key) {
  if (Object.hasOwn(PRESETS, key ?? '')) return PRESETS[key]
  const size = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(key ?? '')
  return size ? { key, mode: 'single', labelW: Number(size[1]), labelH: Number(size[2]) } : PRESETS['62x29']
}

const CSS_PX_PER_MM = 96 / 25.4

/**
 * The size in mm of a design that was saved with a canvas and a preset. The canvas says which way the
 * label lies. A canvas with another shape than the preset has a size of its own, at 96 dots per inch.
 */
export function designSize(canvas, preset) {
  const shape = canvas.width / canvas.height
  const same = (w, h) => Math.abs(shape / (w / h) - 1) < 0.03
  const { labelW, labelH } = preset
  if (same(labelW, labelH)) return { widthMm: labelW, heightMm: labelH }
  if (same(labelH, labelW)) return { widthMm: labelH, heightMm: labelW }
  return { widthMm: canvas.width / CSS_PX_PER_MM, heightMm: canvas.height / CSS_PX_PER_MM }
}

/** Fills in what an element lacks. */
export function normalizeElement(partial = {}) {
  return {
    id: partial.id || `el-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    kind: partial.kind || 'field',
    source: partial.source || '',
    text: partial.text || '',
    x: Number(partial.x ?? 10),
    y: Number(partial.y ?? 10),
    w: Number(partial.w || 140),
    h: Number(partial.h || 30),
    fontSize: Number(partial.fontSize || 12),
  }
}

const newId = () => `el-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`

const TEXT = { text: '', size: 4, bold: false, align: 'left', valign: 'middle', fit: true, lines: 1, invert: false }
const NEW = {
  text: { w: 30, h: 6, ...TEXT },
  barcode: { w: 40, h: 10, text: '' },
  qrcode: { w: 15, h: 15, text: '' },
  logo: { w: 15, h: 8, source: '' },
  picture: { w: 20, h: 20, src: '', photo: false },
  line: { w: 30, h: 0.3 },
  box: { w: 40, h: 15, stroke: 0.5, fill: false, radius: 0 },
  repeat: { w: 20, h: 20, source: '', direction: 'right', line: true, onlyUsed: false, elements: [] },
}

/** An element for a design in mm, with everything that is missing in `partial` filled in. */
export function createElement(partial) {
  const kind = Object.hasOwn(NEW, partial.kind ?? '') ? partial.kind : 'text'
  const element = { id: partial.id || newId(), kind, x: 0, y: 0, rotate: 0, ...NEW[kind] }
  for (const [key, standard] of Object.entries(element)) {
    const value = partial[key]
    if (key === 'elements') element.elements = (value ?? []).filter((child) => child.kind !== 'repeat').map(createElement)
    else if (typeof standard === 'number') element[key] = Number.isFinite(Number(value ?? NaN)) ? Number(value) : standard
    else if (typeof value === typeof standard) element[key] = value
  }
  element.kind = kind
  // Nothing is loaded from somewhere else.
  if (kind === 'picture' && !/^data:image\//.test(element.src)) element.src = ''
  return element
}

/** A design in mm, with everything that is missing in `partial` filled in. */
export function createDesign(partial = {}) {
  return {
    version: 2,
    widthMm: Number(partial.widthMm) || 62,
    heightMm: Number(partial.heightMm) || 29,
    grow: ['width', 'height'].includes(partial.grow) ? partial.grow : '',
    elements: (partial.elements ?? []).map(createElement),
  }
}

const round = (value) => Math.round(value * 100) / 100

/**
 * An older design, as one in mm that looks the same on a label printer: the older ones are squeezed into the part of
 * the label that the printer reaches. A design that is in mm already is only filled in.
 */
export function convertDesign(design) {
  if (isInMm(design)) return createDesign(design)
  const { canvas, widthMm, heightMm } = design
  const margin = unprintableMm({ widthMm, heightMm })
  const scaleX = (widthMm - 2 * margin.x) / canvas.width
  const scaleY = (heightMm - 2 * margin.y) / canvas.height
  return createDesign({
    widthMm: round(widthMm),
    heightMm: round(heightMm),
    elements: design.elements.map((element) => ({
      id: element.id,
      kind: element.kind === 'field' ? 'text' : element.kind,
      x: round(margin.x + element.x * scaleX),
      y: round(margin.y + element.y * scaleY),
      w: round(element.w * scaleX),
      h: round(element.h * scaleY),
      source: element.source,
      text: element.kind === 'text' ? element.text : element.source ? `{${element.source}}` : '',
      size: round(element.fontSize * scaleX),
      valign: 'top',
      // The older ones don't look at the height, so neither may this
      ...(['field', 'text'].includes(element.kind) && { h: round(Math.max(element.h * scaleY, element.fontSize * scaleX)) }),
    })),
  })
}

/** The rolls of the Brother QL printers: `{ widthMm, heightMm, name }`, where `heightMm` is 0 on a continuous one. */
export function labelRolls() {
  return Object.values(MEDIA)
    .filter((media) => String(media.tapeSystem).startsWith('dk') && !media.palette)
    .map((media) => ({ widthMm: media.widthMm, heightMm: media.heightMm ?? 0, name: media.name }))
    .sort((a, b) => Boolean(a.heightMm) - Boolean(b.heightMm) || a.widthMm - b.widthMm || a.heightMm - b.heightMm)
}

/** How much a Brother QL printer leaves white at the sides (`x`) and at the top and bottom (`y`) of a design in mm. */
export function unprintableMm({ widthMm, heightMm, grow }) {
  const engine = DEVICES.QL_800.engines[0]
  const media = grow ? continuousMedia(grow === 'width' ? heightMm : widthMm, engine) : mediaForSize(widthMm, heightMm, engine)
  if (!media) return { x: 0, y: 0 }
  const { rotate, width, height } = layOut(media, engine, widthMm, heightMm, grow)
  const lost = (mm, dots) => Math.max(0, round((mm - (dots / engine.dpi) * 25.4) / 2))
  const across = { x: lost(widthMm, width), y: lost(heightMm, height) }
  if (media.type === 'die-cut') return across
  return rotate ? { x: 0, y: across.y } : { x: across.x, y: 0 }
}
