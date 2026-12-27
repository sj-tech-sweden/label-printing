// Draws a design: on a canvas for a label printer, and as HTML for any other printer.
import { barcodeSvg, drawBarcode, drawQr, qrSvg } from './codes.js'
import { FONT } from './text.js'

/**
 * @typedef {object} Content What the app shows on a label
 * @property {(element: import('./design.js').LabelElement, item: any) => unknown} value
 *   The text of a `field`, or what is in a `barcode` or `qrcode`. In a design in mm it is asked for each field in a
 *   text, as `element.source`. In a repeated part, `item` is what it is repeated for, and a third argument is the item
 *   of the label.
 * @property {(element: import('./design.js').LabelElement, item: any) => string} [logo] The address of a `logo`
 * @property {(element: import('./design.js').MmElement, item: any) => any[]} [items] What a `repeat` is repeated for
 */

/** Draws the label of one item in `area` of a canvas, for a design with a canvas. */
export async function drawLabel(ctx, design, item, content, area) {
  const scaleX = area.width / design.canvas.width
  const scaleY = area.height / design.canvas.height
  for (const element of design.elements) {
    const x = area.x + element.x * scaleX
    const y = area.y + element.y * scaleY
    const w = element.w * scaleX
    const h = element.h * scaleY
    ctx.fillStyle = '#000'
    if (element.kind === 'barcode') drawBarcode(ctx, content.value(element, item), x, y, w, h)
    else if (element.kind === 'qrcode') drawQr(ctx, content.value(element, item), x, y, w, h)
    else if (element.kind === 'logo') await drawLogo(ctx, content.logo?.(element, item), x, y, w, h)
    else {
      ctx.font = `${Math.round(element.fontSize * scaleX)}px Arial, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.fillText(String(textOf(element, item, content)), x, y, w)
    }
  }
}

const textOf = (element, item, content) =>
  (element.kind === 'text' ? element.text : content.value(element, item)) ?? ''

// A logo that can't be loaded is left out: the rest of the label is still of use.
async function drawLogo(ctx, src, x, y, w, h) {
  if (!src) return
  const image = await loadImage(src).catch(() => null)
  if (!image) return
  const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight)
  const [width, height] = [image.naturalWidth * scale, image.naturalHeight * scale]
  ctx.drawImage(image, x + (w - width) / 2, y + (h - height) / 2, width, height)
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => (image.naturalWidth ? resolve(image) : reject(new Error('The image has no size')))
    image.onerror = () => reject(new Error('The image could not be loaded'))
    image.src = src
  })
}

export const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

/** The label of one item as HTML, `widthMm` × `heightMm` large, for a design with a canvas. */
export function labelHtml(design, item, content, widthMm = design.widthMm, heightMm = design.heightMm) {
  const scaleX = widthMm / design.canvas.width
  const scaleY = heightMm / design.canvas.height
  const parts = design.elements.map((element) => {
    const box = `left:${element.x * scaleX}mm;top:${element.y * scaleY}mm;width:${element.w * scaleX}mm;height:${element.h * scaleY}mm;`
    if (element.kind === 'logo') {
      const src = content.logo?.(element, item)
      return src ? `<img src="${escapeHtml(src)}" alt="" style="${box}object-fit:contain">` : ''
    }
    if (element.kind === 'barcode') return `<div style="${box}">${barcodeSvg(content.value(element, item))}</div>`
    if (element.kind === 'qrcode') {
      const side = Math.min(element.w * scaleX, element.h * scaleY)
      return `<div class="qr" style="${box}">${qrSvg(content.value(element, item), `${side}mm`)}</div>`
    }
    return `<div style="${box}font-size:${element.fontSize * scaleX}mm">${escapeHtml(textOf(element, item, content))}</div>`
  })
  return `<div class="label" style="width:${widthMm}mm;height:${heightMm}mm">${parts.join('')}</div>`
}

// A quarter turn or none, as a matrix: from the corner of the content to the box that it is turned in.
function turn({ rotate, x, y, w, h }) {
  return {
    0: { matrix: [1, 0, 0, 1, x, y], width: w, height: h },
    90: { matrix: [0, 1, -1, 0, x + w, y], width: h, height: w },
    180: { matrix: [-1, 0, 0, -1, x + w, y + h], width: w, height: h },
    270: { matrix: [0, -1, 1, 0, x, y + h], width: h, height: w },
  }[((rotate % 360) + 360) % 360] ?? turn({ rotate: 0, x, y, w, h })
}

const LIGHT = [0.299, 0.587, 0.114]
const lightness = (...colours) => colours.reduce((sum, colour, index) => sum + colour * LIGHT[index], 0)
// The same for an SVG image: the shades of a picture, or only black and white
const GREY = `<feColorMatrix values="${`${LIGHT.join(' ')} 0 0 `.repeat(3)}0 0 0 1 0"/>`
const SHARP = `<feComponentTransfer>${['R', 'G', 'B'].map((colour) => `<feFunc${colour} type="discrete" tableValues="0 1"/>`).join('')}</feComponentTransfer>`
const FILTERS = `<defs>${[['label-grey', GREY], ['label-sharp', GREY + SHARP]].map(([id, steps]) => `<filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">${steps}</filter>`).join('')}</defs>`

// The printer only has black. Grey edges of letters would be printed as scattered dots, so each dot is made black or white.
function sharpen(ctx, { x, y, w, h }) {
  const [left, top] = [Math.max(0, x - 2), Math.max(0, y - 2)]
  const [width, height] = [Math.min(ctx.canvas.width, x + w + 2) - left, Math.min(ctx.canvas.height, y + h + 2) - top]
  if (width < 1 || height < 1) return
  const image = ctx.getImageData(left, top, width, height)
  const { data } = image
  for (let at = 0; at < data.length; at += 4) data[at] = data[at + 1] = data[at + 2] = lightness(data[at], data[at + 1], data[at + 2]) < 128 ? 0 : 255
  ctx.putImageData(image, left, top)
}

function drawBox(ctx, { fill, stroke, radius }, scale, width, height) {
  const round = Math.min(radius * scale, width / 2, height / 2)
  const line = Math.max(1, Math.round(stroke * scale))
  ctx.beginPath()
  ctx.roundRect(0, 0, width, height, round)
  const [inside, across] = [width - 2 * line, height - 2 * line]
  if (!fill && inside > 0 && across > 0) ctx.roundRect(line, line, inside, across, Math.max(0, round - line))
  ctx.fill('evenodd')
  return Math.ceil(round)
}

/** Draws a page of `labelPages` in `area` of a canvas, which has the same shape. */
export async function drawPage(ctx, page, area) {
  const scale = area.width / page.widthMm
  for (const part of page.parts) {
    const left = Math.round(area.x + part.x * scale)
    const top = Math.round(area.y + part.y * scale)
    const box = { rotate: part.rotate, x: left, y: top, w: Math.max(1, Math.round(part.w * scale)), h: Math.max(1, Math.round(part.h * scale)) }
    const { matrix, width, height } = turn(box)
    ctx.save()
    ctx.transform(...matrix)
    ctx.fillStyle = '#000'
    if (part.kind === 'line') ctx.fillRect(0, 0, width, height)
    else if (part.kind === 'box') {
      const round = drawBox(ctx, part, scale, width, height)
      for (const x of round ? [box.x, box.x + box.w - round] : []) {
        for (const y of [box.y, box.y + box.h - round]) sharpen(ctx, { x, y, w: round, h: round })
      }
    }
    else if (part.kind === 'barcode') drawBarcode(ctx, part.value, 0, 0, width, height)
    else if (part.kind === 'qrcode') drawQr(ctx, part.value, 0, 0, width, height)
    else if (part.kind === 'logo') await drawLogo(ctx, part.src, 0, 0, width, height)
    else if (part.kind === 'picture') {
      await drawLogo(ctx, part.src, 0, 0, width, height)
      if (!part.photo) sharpen(ctx, box)
    }
    else {
      const { lines, size, x } = part.fitted
      if (part.invert) {
        ctx.fillRect(0, 0, width, height)
        ctx.fillStyle = '#fff'
      }
      ctx.font = `${part.bold ? 'bold ' : ''}${size * scale}px ${FONT}`
      ctx.textAlign = part.align
      ctx.textBaseline = 'alphabetic'
      for (const line of lines) ctx.fillText(line.text, x * scale, line.y * scale)
      sharpen(ctx, box)
    }
    ctx.restore()
  }
}

const ANCHOR = { left: 'start', center: 'middle', right: 'end' }

function boxSvg({ w, h, fill, stroke, radius }) {
  const round = Math.min(radius, w / 2, h / 2)
  if (fill || stroke * 2 >= Math.min(w, h)) return `<rect width="${w}" height="${h}" rx="${round}"/>`
  return `<rect x="${stroke / 2}" y="${stroke / 2}" width="${w - stroke}" height="${h - stroke}" rx="${Math.max(0, round - stroke / 2)}" fill="none" stroke="#000" stroke-width="${stroke}"/>`
}

function partSvg(part, asPrinted) {
  const { matrix, width, height } = turn(part)
  let inside = ''
  if (part.kind === 'line') inside = `<rect width="${width}" height="${height}"/>`
  else if (part.kind === 'box') inside = boxSvg(part)
  else if (part.kind === 'barcode') inside = barcodeSvg(part.value, width, height)
  else if (part.kind === 'qrcode') {
    const side = Math.min(width, height)
    inside = `<g transform="translate(${(width - side) / 2} ${(height - side) / 2})">${qrSvg(part.value, side)}</g>`
  } else if (part.src) {
    const filter = asPrinted && part.kind === 'picture' ? ` filter="url(#label-${part.photo ? 'grey' : 'sharp'})"` : ''
    inside = `<image href="${escapeHtml(part.src)}" width="${width}" height="${height}"${filter}/>`
  } else {
    const { lines, size, x } = part.fitted
    const black = part.invert ? `<rect width="${width}" height="${height}"/>` : ''
    inside = `${black}<g font-size="${size}"${part.bold ? ' font-weight="bold"' : ''}${part.invert ? ' fill="#fff"' : ''} text-anchor="${ANCHOR[part.align]}">${lines
      .map((line) => `<text x="${x}" y="${line.y}">${escapeHtml(line.text)}</text>`)
      .join('')}</g>`
  }
  return `<g transform="matrix(${matrix.join(' ')})">${inside}</g>`
}

/**
 * A page of `labelPages` as an SVG image, for an editor or a preview. `width` and `height` are any CSS length. A barcode
 * that can't be written throws a `LabelPrintError`, or is left out with `skipBad`. With `asPrinted`, pictures have no
 * colours, as on a label printer.
 */
export function pageSvg(page, { width = `${page.widthMm}mm`, height = `${page.heightMm}mm`, skipBad = false, asPrinted = false } = {}) {
  const parts = page.parts.map((part) => {
    try {
      return partSvg(part, asPrinted)
    } catch (error) {
      if (skipBad) return ''
      throw error
    }
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${page.widthMm} ${page.heightMm}" font-family="${escapeHtml(FONT)}" text-rendering="geometricPrecision" fill="#000">${asPrinted && page.parts.some((part) => part.kind === 'picture') ? FILTERS : ''}${parts.join('')}</svg>`
}
