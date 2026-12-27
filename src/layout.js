// Where everything on a label goes, for designs in mm. The label printer, the page for other printers and an editor all
// draw what comes out of here, so they show the same.
import { barcodeModules, qrModules } from './codes.js'
import { fillIn, fitText } from './text.js'

// The longest label that a QL prints in one go. What doesn't fit goes on the next label.
export const LONGEST_MM = 1000
const LINE_MM = 0.2
const EPSILON = 0.001
// Thinner bars than two dots at 300 dpi, and smaller squares than three, are hard to scan.
const THINNEST_BAR_MM = 0.169
const SMALLEST_SQUARE_MM = 0.25
// White letters have some black before and after them, for their size.
const BLACK_BESIDE = 0.25

/**
 * One label. All sizes are in mm.
 * @typedef {object} LabelPage
 * @property {number} widthMm
 * @property {number} heightMm
 * @property {object[]} parts What to draw: `{ id, kind, x, y, w, h, rotate, … }`
 * @property {string[]} empty The ids of the codes that are left out, because this item has no value for them
 */

/** Whether a design is measured in mm. The older ones have a canvas instead. */
export const isInMm = (design) => design.version === 2

/**
 * The labels of one item. There is more than one when a repeating part doesn't fit on the first.
 * @returns {LabelPage[]}
 */
export function labelPages(design, item, content) {
  // The side that grows, and the one across it
  const along = design.grow === 'height' ? ['y', 'h'] : ['x', 'w']
  const repeats = design.elements
    .filter((element) => element.kind === 'repeat')
    .map((element) => ({ element, items: [...(content.items?.(element, item) ?? [])], ...directionOf(element) }))
  const grows = (repeat) => Boolean(design.grow) && repeat.at === along[0]

  for (const repeat of repeats) {
    const end = repeat.element[repeat.at] + repeat.element[repeat.side]
    repeat.pushes = (element) => grows(repeat) && element !== repeat.element && element[repeat.at] >= end - EPSILON
    const after = design.elements.filter(repeat.pushes)
    const tail = Math.max(0, ...after.map((element) => element[repeat.at] + element[repeat.side] - end))
    const room = grows(repeat)
      ? LONGEST_MM - tail - marginOf(design, along[0])
      : design[repeat.at === 'x' ? 'widthMm' : 'heightMm']
    repeat.most = Math.max(1, Math.floor((room - repeat.element[repeat.at] + EPSILON) / repeat.element[repeat.side]))
  }
  const count = Math.max(1, ...repeats.map((repeat) => Math.ceil(repeat.items.length / repeat.most)))
  return Array.from({ length: count }, (_, index) => {
    const shown = repeats.map((repeat) => ({
      ...repeat,
      items: repeat.items.slice(index * repeat.most, (index + 1) * repeat.most),
    }))
    return onePage(design, item, content, shown, along)
  })
}

const directionOf = (element) => (element.direction === 'down' ? { at: 'y', side: 'h' } : { at: 'x', side: 'w' })

// The end of a label that grows has as much space as its start.
const marginOf = (design, at) => {
  const elements = design.elements.filter((element) => !follows(design, element))
  return elements.length ? Math.max(0, Math.min(...elements.map((element) => element[at]))) : 0
}

/** A box that goes to the end of a label that grows, such as a frame around all of it, becomes longer with it. */
function follows(design, { kind, x, y, w, h }) {
  if (kind !== 'box' || !design.grow) return false
  return design.grow === 'width' ? x + w >= design.widthMm - Math.max(x, 0) - EPSILON : y + h >= design.heightMm - Math.max(y, 0) - EPSILON
}

function onePage(design, item, content, repeats, [at, side]) {
  const parts = []
  const empty = []
  let end = 0
  for (const element of design.elements) {
    const moved = { ...element }
    for (const repeat of repeats) {
      if (repeat.pushes(element)) moved[repeat.at] += (repeat.items.length - 1) * repeat.element[repeat.side]
    }
    const repeat = repeats.find((each) => each.element === element)
    if (repeat) {
      parts.push(...repeated(repeat, item, content, empty))
      end = Math.max(end, moved[at] + moved[side] * (repeat.at === at ? repeat.items.length : 1))
      continue
    }
    const part = partOf(moved, item, content, undefined, empty)
    if (!part) continue
    parts.push(part)
    if (follows(design, element)) continue
    // A label is only as long as its text needs, also when there is room for a longer one.
    const shrinks = part.kind === 'text' && at === 'x' && !part.rotate && part.align === 'left'
    end = Math.max(end, moved[at] + (shrinks ? part.fitted.width + (part.invert ? 2 * part.fitted.x : 0) : moved[side]))
  }
  const page = { widthMm: design.widthMm, heightMm: design.heightMm, parts, empty }
  if (design.grow) {
    const key = at === 'x' ? 'widthMm' : 'heightMm'
    page[key] = Math.min(LONGEST_MM, Math.max(design[key], Math.ceil((end + marginOf(design, at)) * 10 - EPSILON) / 10))
    for (const element of design.elements) {
      if (!follows(design, element)) continue
      const part = parts.find((each) => each.id === element.id)
      part[side] = Math.max(0.1, part[side] + page[key] - design[key])
    }
  }
  return page
}

function repeated({ element, items, at, side }, item, content, empty) {
  const parts = []
  items.forEach((each, index) => {
    const from = { x: element.x, y: element.y }
    from[at] += index * element[side]
    for (const child of element.elements) {
      const part = partOf({ ...child, x: from.x + child.x, y: from.y + child.y }, each, content, item, empty)
      if (part) parts.push({ ...part, index, repeat: element.id })
    }
  })
  if (element.line) {
    for (let index = 0; index <= items.length && items.length; index += 1) {
      const middle = element[at] + index * element[side] - LINE_MM / 2
      const box = at === 'x' ? { x: middle, y: element.y, w: LINE_MM, h: element.h } : { x: element.x, y: middle, w: element.w, h: LINE_MM }
      parts.push({ id: element.id, repeat: element.id, kind: 'line', rotate: 0, ...box })
    }
  }
  return parts
}

function partOf(element, item, content, parent, empty) {
  const { id, kind, x, y, w, h, rotate = 0 } = element
  const part = { id, kind, x, y, w, h, rotate }
  if (kind === 'line') return part
  if (kind === 'box') return { ...part, stroke: element.stroke, fill: element.fill, radius: element.radius }
  if (kind === 'picture') return element.src ? { ...part, src: element.src, photo: element.photo } : null
  if (kind === 'logo') {
    const src = content.logo?.(element, item, parent)
    return src ? { ...part, src } : null
  }
  const value = fillIn(element.text, (source) => content.value({ ...element, source }, item, parent))
  if (!value) {
    if (kind !== 'text') empty.push(id)
    return null
  }
  if (kind !== 'text') return { ...part, value }
  const [width, height] = rotate % 180 ? [h, w] : [w, h]
  const { bold = false, align = 'left', invert = false } = element
  if (!invert) return { ...part, value, bold, align, fitted: fitText(value, element, width, height) }
  const beside = Math.min(element.size * BLACK_BESIDE, width / 10)
  const fitted = fitText(value, element, width - 2 * beside, height)
  return { ...part, value, bold, align, invert, fitted: { ...fitted, x: fitted.x + beside } }
}

/**
 * What the user should know before a design is printed, as `{ id, code, value }` for each element once:
 * - `bad-barcode`: the value has a character that a barcode can't hold
 * - `bad-qrcode`: the value is too long for a QR code
 * - `small-code`: the bars or squares are too small to scan
 * - `close-code`: something is on top of a code, or so close that it is hard to scan
 * - `no-value`: a code is left out, because there is no value for it
 * - `hidden`: it can't be seen, because it is black on black or under something black
 * - `text-cut`: the text is too long for its box
 * - `outside`: it is not whole on the label, or is where a label printer can't print
 */
export function checkLabels(pages, margin = { x: 0, y: 0 }) {
  const found = new Map()
  const report = (part, code) => {
    const key = `${part.id} ${code}`
    if (!found.has(key)) found.set(key, { id: part.id, code, value: part.value })
  }
  for (const { widthMm, heightMm, parts, empty = [] } of pages) {
    for (const id of empty) report({ id }, 'no-value')
    for (const part of parts) {
      const { kind, w, h } = part
      const box = lettersOf(part)
      const over = (from, length, all, edge) => from < edge - 0.05 || from + length > all - edge + 0.05
      // Lines and black areas may go all the way to the edge.
      if (kind !== 'line' && !part.fill && (over(box.x, box.w, widthMm, margin.x) || over(box.y, box.h, heightMm, margin.y))) report(part, 'outside')
      if (part.fitted?.cut) report(part, 'text-cut')
      if (isHidden(part, parts)) report(part, 'hidden')
      if (kind === 'barcode') {
        try {
          if ((part.rotate % 180 ? h : w) / barcodeModules(part.value) < THINNEST_BAR_MM) report(part, 'small-code')
        } catch {
          report(part, 'bad-barcode')
        }
      }
      let space = 0
      if (kind === 'qrcode') {
        try {
          space = Math.min(w, h) / qrModules(part.value)
          if (space < SMALLEST_SQUARE_MM) report(part, 'small-code')
        } catch {
          report(part, 'bad-qrcode')
        }
      }
      if (['barcode', 'qrcode'].includes(kind) && parts.some((other) => other !== part && inksOf(other).some((ink) => near(box, ink, space / 2)))) report(part, 'close-code')
    }
  }
  return [...found.values()]
}

// Whether two boxes have less than `space` between them. Boxes that just touch are rounded.
function near(one, other, space) {
  const apart = (at, side) => Math.max(other[at] - one[at] - one[side], one[at] - other[at] - other[side])
  return Math.max(apart('x', 'w'), apart('y', 'h')) < space - 0.05
}

const isBlack = (part) => (part.kind === 'box' ? part.fill : Boolean(part.invert))

// Black on black, or under something black. A code says `close-code` instead.
function isHidden(part, parts) {
  if (!['text', 'logo', 'picture'].includes(part.kind)) return false
  // White letters are only hidden by what comes after them, and so is a picture, which has its own white.
  const from = part.invert || part.kind === 'picture' ? parts.indexOf(part) + 1 : 0
  return parts.slice(from).some((other) => other !== part && isBlack(other) && near(lettersOf(part), other, 0))
}

/** Where something is black, as boxes. A frame is empty inside. */
function inksOf(part) {
  const { x, y, w, h, stroke } = part
  if (part.kind !== 'box' || part.fill) return [part.invert ? part : lettersOf(part)]
  return [
    { x, y, w, h: stroke },
    { x, y: y + h - stroke, w, h: stroke },
    { x, y, w: stroke, h },
    { x: x + w - stroke, y, w: stroke, h },
  ]
}

/** Where something is in its box. The box of a text may be larger than what is in it, and a QR code is square. */
function lettersOf(part) {
  const { kind, x, y, w, h, rotate } = part
  if (kind === 'qrcode') {
    const side = Math.min(w, h)
    return { x: x + (w - side) / 2, y: y + (h - side) / 2, w: side, h: side }
  }
  if (kind !== 'text' || !part.fitted.lines.length) return { x, y, w, h }
  const { width, size, lines, x: anchor } = part.fitted
  const left = part.align === 'center' ? anchor - width / 2 : part.align === 'right' ? anchor - width : anchor
  const top = lines[0].y - size * 0.75
  const bottom = lines.at(-1).y + size * 0.22
  const ink = { w: width, h: bottom - top }
  // Turned clockwise with its box
  if (rotate === 90) return { x: x + w - bottom, y: y + left, w: ink.h, h: ink.w }
  if (rotate === 180) return { x: x + w - left - width, y: y + h - bottom, ...ink }
  if (rotate === 270) return { x: x + top, y: y + h - left - width, w: ink.h, h: ink.w }
  return { x: x + left, y: y + top, ...ink }
}
