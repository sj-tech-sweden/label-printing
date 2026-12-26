// Draws a design: on a canvas for a label printer, and as HTML for any other printer.
import { barcodeSvg, drawBarcode, drawQr, qrSvg } from './codes.js'

/**
 * @typedef {object} Content What the app shows on a label
 * @property {(element: import('./design.js').LabelElement, item: any) => unknown} value
 *   The text of a `field`, or what is in a `barcode` or `qrcode`
 * @property {(element: import('./design.js').LabelElement, item: any) => string} [logo] The address of a `logo`
 */

/** Draws the label of one item in `area` of a canvas. */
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

/** The label of one item as HTML, `widthMm` × `heightMm` large. */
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
