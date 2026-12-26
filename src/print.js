// Prints labels.
import { continuousMedia, describeMedia, layOut, mediaForSize } from './media.js'
import { openPrinter, sendCanvases } from './printer.js'
import { drawLabel, escapeHtml, labelHtml, loadImage } from './render.js'
import { LabelPrintError } from './errors.js'

/**
 * Prints a design on the connected Brother printer, one label for each item. Uses the roll that the
 * printer says it has, else the one that fits the size of the design. Nothing is printed when one of the
 * labels can't be drawn.
 * @param {object} job
 * @param {import('./design.js').LabelDesign} job.design
 * @param {any[]} job.items
 * @param {import('./render.js').Content} job.content
 * @param {boolean} [job.cut] Cut after each label
 */
export async function printDesign({ design, items, content, cut = true }) {
  return printDrawn(design, items, cut, (ctx, item, area) => drawLabel(ctx, design, item, content, area))
}

/** Prints a frame with the name of each side, to see how labels come out of a printer. */
export async function printCalibration({ widthMm, heightMm, cut = true }) {
  return printDrawn({ widthMm, heightMm }, [null], cut, (ctx, _item, area) => drawCalibration(ctx, area))
}

async function printDrawn({ widthMm, heightMm }, items, cut, draw) {
  const { engine, media: loaded } = await openPrinter()
  const media = loaded ?? mediaForSize(widthMm, heightMm, engine)
  if (!media) throw new LabelPrintError('unknown-media', `No roll is known for ${widthMm} × ${heightMm} mm`, { widthMm, heightMm })
  const { width, height, area, rotate } = layOut(media, engine, widthMm, heightMm)
  const canvases = []
  for (const item of items) {
    const { canvas, ctx } = whiteCanvas(width, height)
    await draw(ctx, item, area)
    canvases.push(canvas)
  }
  return sendCanvases(canvases, media, { cut, rotate })
}

/**
 * Prints ready images on a continuous roll of `widthMm`, for labels that are drawn on a server. They are
 * printed dot for dot, so they must have the resolution of the printer (300 dpi for the QL models). An image
 * as wide as the roll loses the same on both sides, where the printer can't print.
 * @param {string[]} images Addresses, such as `data:image/png;base64,…`
 * @param {{ widthMm: number, cut?: boolean }} options
 */
export async function printImages(images, { widthMm, cut = true }) {
  const { engine, media: loaded } = await openPrinter()
  if (loaded && (loaded.type !== 'continuous' || loaded.widthMm !== widthMm)) {
    throw new LabelPrintError('wrong-media', `The printer has ${loaded.name}, not a continuous roll of ${widthMm} mm`, {
      widthMm,
      loaded: describeMedia(loaded),
    })
  }
  const media = loaded ?? continuousMedia(widthMm, engine)
  if (!media) throw new LabelPrintError('unknown-media', `No continuous roll of ${widthMm} mm is known`, { widthMm })
  const across = layOut(media, engine, widthMm, widthMm).width
  const canvases = []
  for (const src of images) {
    const image = await loadImage(src).catch((error) => {
      throw new LabelPrintError('bad-image', error.message)
    })
    const { canvas, ctx } = whiteCanvas(across, image.naturalHeight)
    ctx.drawImage(image, Math.round((across - image.naturalWidth) / 2), 0)
    canvases.push(canvas)
  }
  return sendCanvases(canvases, media, { cut, rotate: 0 })
}

function whiteCanvas(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  return { canvas, ctx }
}

function drawCalibration(ctx, { x, y, width, height }) {
  const side = Math.min(width, height)
  const line = Math.max(2, Math.round(side * 0.02))
  const block = Math.round(side * 0.16)
  const pad = line * 2
  ctx.fillStyle = '#000'
  ctx.strokeStyle = '#000'
  ctx.lineWidth = line
  ctx.strokeRect(x + line / 2, y + line / 2, width - line, height - line)
  ctx.fillRect(x, y, block, block)
  ctx.font = `bold ${Math.round(side * 0.13)}px Arial, sans-serif`
  const write = (text, align, baseline, atX, atY) => {
    ctx.textAlign = align
    ctx.textBaseline = baseline
    ctx.fillText(text, x + atX, y + atY)
  }
  write('TOP', 'center', 'top', width / 2, pad)
  write('BOTTOM', 'center', 'bottom', width / 2, height - pad)
  write('LEFT', 'left', 'middle', pad, height / 2)
  write('RIGHT', 'right', 'middle', width - pad, height / 2)
}

const IMAGE_WAIT_MS = 3000

/**
 * Prints a design on any printer, through the print window of the browser. Must follow a click, or the
 * browser blocks the window.
 * @param {object} job
 * @param {import('./design.js').LabelDesign} job.design
 * @param {any[]} job.items
 * @param {import('./render.js').Content} job.content
 * @param {object} [job.sheet] A preset with `mode: 'grid'`, for many labels on a page
 * @param {string} [job.title] The title of the window
 */
export async function printOnPaper({ design, items, content, sheet, title = '' }) {
  const html = pageHtml({ design, items, content, sheet, title })
  const page = window.open('', '_blank', 'width=1200,height=900')
  if (!page) throw new LabelPrintError('popup-blocked', 'The browser blocked the window')
  page.document.write(html)
  page.document.close()

  const waiting = [...page.document.images].filter((image) => !image.complete)
  await Promise.race([
    Promise.all(waiting.map((image) => new Promise((resolve) => (image.onload = image.onerror = resolve)))),
    new Promise((resolve) => setTimeout(resolve, waiting.length ? IMAGE_WAIT_MS : 0)),
  ])
  page.focus()
  page.print()
  return { count: items.length }
}

/** The page that `printOnPaper` prints. */
export function pageHtml({ design, items, content, sheet, title = '' }) {
  const grid = sheet?.mode === 'grid' ? sheet : null
  const perPage = grid ? grid.cols * grid.rows : 1
  const pages = []
  for (let start = 0; start < items.length; start += perPage) {
    const labels = items
      .slice(start, start + perPage)
      .map((item) => labelHtml(design, item, content, grid?.labelW, grid?.labelH))
    pages.push(`<section>${labels.join('')}</section>`)
  }
  const [width, height] = grid ? [grid.pageW, grid.pageH] : [design.widthMm, design.heightMm]
  const gridCss = grid
    ? `section{display:grid;align-content:start;box-sizing:border-box;padding:${grid.marginY}mm 0 0 ${grid.marginX}mm;grid-template-columns:repeat(${grid.cols},${grid.labelW}mm);grid-auto-rows:${grid.labelH}mm;gap:${grid.gapY}mm ${grid.gapX}mm}`
    : ''
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
@page{size:${width}mm ${height}mm;margin:0}
body{margin:0;background:#fff;color:#000;font-family:Arial,sans-serif;print-color-adjust:exact;-webkit-print-color-adjust:exact}
section{width:${width}mm;height:${height}mm;overflow:hidden;break-after:page}
section:last-child{break-after:auto}
${gridCss}
.label{position:relative;overflow:hidden}
.label>*{position:absolute;overflow:hidden}
.label svg{display:block}
.qr{display:flex;align-items:center;justify-content:center}
@media screen{section{outline:1px dashed #cbd5e1;margin:6mm auto}}
</style></head><body>${pages.join('')}</body></html>`
}
