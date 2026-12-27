// Puts a design in mm on a label of another size.
import { createDesign, unprintableMm } from './design.js'

const round = (value) => Math.round(value * 100) / 100
const GAP_MM = 1
// Up to here a design can be stretched and still look like itself.
const MOST_STRETCH = 1.5

/** The part of a label where a design has its content: what the printer reaches, and a little less at the sides. */
function areaOf(size) {
  const margin = unprintableMm(size)
  const least = Math.min(1, size.widthMm * 0.05, size.heightMm * 0.05)
  const [x, y] = [Math.max(margin.x, least), Math.max(margin.y, least)]
  return { x, y, w: size.widthMm - 2 * x, h: size.heightMm - 2 * y }
}

/**
 * A design that is made for one label, on a label of another size: `{ widthMm, heightMm, grow }`. It is made larger or
 * smaller, and stretched a little if needed. When the shape is too different its parts are placed anew: under each other, or
 * with the QR code beside the rest. A design with a repeated part, with a box, with something turned or with a vertical line is only
 * stretched, and the spacing of a repeated part stays the same from one roll to another.
 * @param {import('./design.js').MmDesign} design
 * @param {{ widthMm: number, heightMm: number, grow?: ''|'width'|'height' }} size
 * @param {number} [lengthMm] How long a design that grows is now. Without it, its shortest length is used.
 */
export function fitDesign(design, { widthMm, heightMm, grow = '' }, lengthMm) {
  const from = createDesign(design)
  if (from.grow && lengthMm) from[`${from.grow}Mm`] = lengthMm
  const next = { ...from, widthMm, heightMm, grow }
  if (!from.elements.length) return next
  const old = areaOf(from)
  const area = areaOf(next)
  let [scaleX, scaleY] = [area.w / old.w, area.h / old.h]

  if (grow) {
    // The length follows from the content, so only the width of the roll counts.
    const across = grow === 'width' ? scaleY : scaleX
    const same = from.grow === grow && from.elements.some((element) => element.kind === 'repeat')
    const along = same ? 1 : across
    ;[scaleX, scaleY] = grow === 'width' ? [along, across] : [across, along]
    const side = `${grow}Mm`
    next[side] = round(Math.min(1000, Math.max(5, (from.grow === grow ? design[side] : from[side]) * along)))
    if (from.grow && from.grow !== grow) return { ...next, elements: placed(from.elements, areaOf(next)) ?? stretched(from.elements, old, area, scaleX, scaleY) }
    return { ...next, elements: stretched(from.elements, old, area, scaleX, scaleY) }
  }
  const stretch = Math.max(scaleX / scaleY, scaleY / scaleX)
  const anew = stretch > MOST_STRETCH ? placed(from.elements, area) : null
  return { ...next, elements: anew ?? stretched(from.elements, old, area, scaleX, scaleY) }
}

function stretched(elements, old, area, scaleX, scaleY, inside = false) {
  const both = Math.min(scaleX, scaleY)
  return elements.map((element) => {
    const { kind, w, h } = element
    const next = {
      ...element,
      x: inside ? element.x * scaleX : area.x + (element.x - old.x) * scaleX,
      y: inside ? element.y * scaleY : area.y + (element.y - old.y) * scaleY,
      w: w * scaleX,
      h: h * scaleY,
    }
    // A line stays as thin as it is.
    if (kind === 'line') Object.assign(next, w > h ? { h } : { w })
    if (kind === 'qrcode') {
      // As large as before in its place, and in the middle of it
      const side = Math.min(w, h) * both
      Object.assign(next, { x: next.x + (next.w - side) / 2, y: next.y + (next.h - side) / 2, w: side, h: side })
    }
    if (kind === 'text') next.size = Math.max(1, element.size * (element.rotate % 180 ? scaleX : scaleX === 1 ? scaleY : both))
    if (kind === 'repeat') next.elements = stretched(element.elements, old, area, scaleX, scaleY, true)
    return tidy(next)
  })
}

const tidy = (element) => {
  const { x, y, w, h, size } = element
  return { ...element, x: round(Math.max(0, x)), y: round(Math.max(0, y)), w: round(w), h: round(h), ...(size && { size: round(size) }) }
}

/** The elements placed anew, or null for a design where that would lose something. */
function placed(elements, area) {
  const vertical = (element) => element.kind === 'line' && element.h > element.w
  if (elements.some((element) => ['repeat', 'box'].includes(element.kind) || element.rotate || vertical(element))) return null
  const inOrder = [...elements].sort((a, b) => (Math.abs(a.y - b.y) > 1 ? a.y - b.y : a.x - b.x))
  const code = inOrder.find((element) => element.kind === 'qrcode')
  // In the order that they had, which says what is on top
  const asBefore = (all) => elements.map((element) => all.find((each) => each.id === element.id))
  if (area.w < area.h * 1.4 || !code) return asBefore(stacked(inOrder, area, true))

  // The QR code to the right, as high as the label, and the rest to the left of it
  const others = inOrder.filter((element) => element !== code)
  const side = Math.min(area.h, others.length ? area.w * 0.45 : area.w)
  const right = { ...code, x: others.length ? area.x + area.w - side : area.x + (area.w - side) / 2, y: area.y + (area.h - side) / 2, w: side, h: side }
  const rest = others.length ? stacked(others, { ...area, w: area.w - side - 2 * GAP_MM }, false) : []
  return asBefore([...rest, tidy(right)])
}

/** One under the other. Each gets its share of the height, but no more than looks right for the width. */
function stacked(elements, area, middle) {
  const natural = ({ kind, h, size, lines }) => (kind === 'text' ? size * 1.25 * lines : h)
  const most = ({ kind, h, lines }) =>
    ({ text: area.w * 0.2 * lines, qrcode: area.w, barcode: area.w * 0.5, logo: area.w * 0.5, picture: area.w * 0.6, line: h })[kind]
  const gap = Math.min(GAP_MM, area.h * 0.03)
  const room = area.h - gap * (elements.length - 1)
  const heights = (scale) => elements.map((element) => (element.kind === 'line' ? element.h : Math.min(natural(element) * scale, most(element))))
  const total = (scale) => heights(scale).reduce((sum, height) => sum + height, 0)
  let [low, high] = [0, 50]
  for (let step = 0; step < 40; step += 1) {
    const scale = (low + high) / 2
    if (total(scale) > room) high = scale
    else low = scale
  }
  const found = heights(low)
  let y = area.y + Math.max(0, room - total(low)) / 2
  return elements.map((element, index) => {
    const h = found[index]
    const next = { ...element, x: area.x, y, w: area.w, h }
    if (element.kind === 'qrcode') Object.assign(next, { x: area.x + (area.w - h) / 2, w: h })
    if (element.kind === 'text') Object.assign(next, { size: h / element.lines / 1.15, ...(middle && { align: 'center' }) })
    y += h + gap
    return tidy(next)
  })
}
