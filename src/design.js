// A label design: elements on a canvas. The app saves it, and says what each element shows.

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
 */

/** Sizes to choose from. `grid` is a sheet with many labels. */
export const PRESETS = Object.freeze({
  '62x29': { key: '62x29', mode: 'single', labelW: 62, labelH: 29 },
  '62x100': { key: '62x100', mode: 'single', labelW: 62, labelH: 100 },
  '50x25': { key: '50x25', mode: 'single', labelW: 50, labelH: 25 },
  'a4-3x8': {
    key: 'a4-3x8',
    mode: 'grid',
    pageW: 210,
    pageH: 297,
    cols: 3,
    rows: 8,
    labelW: 63.5,
    labelH: 33.9,
    gapX: 2.5,
    gapY: 0,
    marginX: 8,
    marginY: 12,
  },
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
