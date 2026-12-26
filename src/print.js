// Prints labels. Each is made into what is sent right away: the pictures of many labels don't fit in the memory.
import { encodeLabel } from './encode.js'
import { isInMm, labelPages } from './layout.js'
import { continuousMedia, describeMedia, layOut, mediaForSize, trueSize } from './media.js'
import { openPrinter, sendJobs } from './printer.js'
import { drawLabel, drawPage, escapeHtml, labelHtml, loadImage, pageSvg } from './render.js'
import { LabelPrintError } from './errors.js'

/**
 * Prints a design on the connected Brother printer, one label for each item. Uses the roll that the
 * printer says it has, else the one that fits the size of the design. Nothing is printed when one of the
 * labels can't be drawn.
 * @param {object} job
 * @param {import('./design.js').LabelDesign | import('./design.js').MmDesign} job.design
 * @param {any[]} job.items
 * @param {import('./render.js').Content} job.content
 * @param {boolean} [job.cut] Cut after each label
 * @param {number} [job.copies] How many of each label, after each other
 * @param {(sent: number, count: number) => void} [job.onProgress] Called after each label that is sent
 * @param {AbortSignal} [job.signal] Stops before the next label, with the error `stopped`
 */
export async function printDesign({ design, items, content, copies = 1, ...options }) {
  if (isInMm(design)) return printPages(design, repeated(pagesOf(design, items, content), copies), options)
  return printDrawn(design, repeated(items, copies), options, (ctx, item, area) => drawLabel(ctx, design, item, content, area))
}

const repeated = (all, copies) => all.flatMap((each) => Array(copies).fill(each))

/** Prints a frame with the name of each side, to see how labels come out of a printer. */
export async function printCalibration({ widthMm, heightMm, cut = true }) {
  return printDrawn({ widthMm, heightMm }, [null], { cut }, (ctx, _item, area) => drawCalibration(ctx, area))
}

const pagesOf = (design, items, content) => items.flatMap((item) => labelPages(design, item, content))

// Labels from a design in mm keep their true size, and may be of different lengths.
async function printPages({ widthMm, heightMm, grow }, pages, { cut = true, ...options }) {
  const { device, engine, media: loaded } = await openPrinter()
  const across = grow === 'width' ? heightMm : widthMm
  if (grow && loaded && (loaded.type !== 'continuous' || loaded.widthMm < Math.floor(across))) {
    throw new LabelPrintError('wrong-media', `The printer has ${loaded.name}, not a continuous roll of ${across} mm`, {
      widthMm: across,
      loaded: describeMedia(loaded),
    })
  }
  const media = loaded ?? (grow ? continuousMedia(Math.round(across), engine) : mediaForSize(widthMm, heightMm, engine))
  if (!media) throw new LabelPrintError('unknown-media', `No roll is known for ${widthMm} × ${heightMm} mm`, { widthMm, heightMm })
  const jobs = []
  for (const [index, page] of pages.entries()) {
    if (page === pages[index - 1]) {
      jobs.push(jobs.at(-1)) // a copy
      continue
    }
    const laid = layOut(media, engine, page.widthMm, page.heightMm, grow)
    const area = trueSize(media, engine, laid, page.widthMm, page.heightMm)
    if (!area) {
      throw new LabelPrintError('too-large', `A label of ${page.widthMm} × ${page.heightMm} mm doesn't fit on ${media.name}`, {
        widthMm: page.widthMm,
        heightMm: page.heightMm,
        loaded: describeMedia(media),
      })
    }
    const { canvas, ctx } = whiteCanvas(laid.width, laid.height)
    await drawPage(ctx, page, area)
    jobs.push(encodeLabel(pixels(canvas), media, device, { cut, rotate: laid.rotate }))
  }
  return sendJobs(jobs, options)
}

async function printDrawn({ widthMm, heightMm }, items, { cut = true, ...options }, draw) {
  const { device, engine, media: loaded } = await openPrinter()
  const media = loaded ?? mediaForSize(widthMm, heightMm, engine)
  if (!media) throw new LabelPrintError('unknown-media', `No roll is known for ${widthMm} × ${heightMm} mm`, { widthMm, heightMm })
  const { width, height, area, rotate } = layOut(media, engine, widthMm, heightMm)
  const jobs = []
  for (const item of items) {
    const { canvas, ctx } = whiteCanvas(width, height)
    await draw(ctx, item, area)
    jobs.push(encodeLabel(pixels(canvas), media, device, { cut, rotate }))
  }
  return sendJobs(jobs, options)
}

/**
 * Prints ready images on a continuous roll of `widthMm`, for labels that are drawn on a server. They are
 * printed dot for dot, so they must have the resolution of the printer (300 dpi for the QL models). An image
 * as wide as the roll loses the same on both sides, where the printer can't print.
 * @param {string[]} images Addresses, such as `data:image/png;base64,…`
 * @param {{ widthMm: number, cut?: boolean }} options
 */
export async function printImages(images, { widthMm, cut = true }) {
  const { device, engine, media: loaded } = await openPrinter()
  if (loaded && (loaded.type !== 'continuous' || loaded.widthMm !== widthMm)) {
    throw new LabelPrintError('wrong-media', `The printer has ${loaded.name}, not a continuous roll of ${widthMm} mm`, {
      widthMm,
      loaded: describeMedia(loaded),
    })
  }
  const media = loaded ?? continuousMedia(widthMm, engine)
  if (!media) throw new LabelPrintError('unknown-media', `No continuous roll of ${widthMm} mm is known`, { widthMm })
  const across = layOut(media, engine, widthMm, widthMm).width
  const jobs = []
  for (const src of images) {
    const image = await loadImage(src).catch((error) => {
      throw new LabelPrintError('bad-image', error.message)
    })
    const { canvas, ctx } = whiteCanvas(across, image.naturalHeight)
    ctx.drawImage(image, Math.round((across - image.naturalWidth) / 2), 0)
    jobs.push(encodeLabel(pixels(canvas), media, device, { cut, rotate: 0 }))
  }
  return sendJobs(jobs)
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

const pixels = (canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)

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
 * @param {import('./design.js').LabelDesign | import('./design.js').MmDesign} job.design
 * @param {any[]} job.items
 * @param {import('./render.js').Content} job.content
 * @param {object} [job.sheet] A preset with `mode: 'grid'`, for many labels on a page
 * @param {string} [job.title] The title of the window
 * @param {number} [job.copies] How many of each label, after each other
 * @param {number} [job.skip] How many labels are gone already on the first sheet
 */
export async function printOnPaper({ design, items, content, sheet, title = '', copies = 1, skip = 0 }) {
  const html = pageHtml({ design, items, content, sheet, title, copies, skip })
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
  return { count: items.length * copies }
}

/** The page that `printOnPaper` prints. */
export function pageHtml({ design, items, content, sheet, title = '', copies = 1, skip = 0 }) {
  const grid = sheet?.mode === 'grid' ? sheet : null
  const pictures = new Map()
  const labels = isInMm(design)
    ? repeated(pagesOf(design, items, content), copies).map((page) => ({ page, html: onlyOnce(pageInHtml(page, grid), pictures) }))
    : repeated(items, copies).map((item) => ({ page: design, html: labelHtml(design, item, content, grid?.labelW, grid?.labelH) }))
  const perPage = grid ? grid.cols * grid.rows : 1
  if (grid && labels.length) labels.unshift(...Array.from({ length: skip % perPage }, () => ({ page: design, html: '<div></div>' })))
  // Labels that grow have different sizes, so each size has a page of its own.
  const sizes = []
  const sections = []
  for (let start = 0; start < labels.length; start += perPage) {
    const { page } = labels[start]
    const size = grid ? `${grid.pageW}mm ${grid.pageH}mm` : `${page.widthMm}mm ${page.heightMm}mm`
    if (!sizes.includes(size)) sizes.push(size)
    const inside = labels.slice(start, start + perPage).map((label) => label.html)
    const at = sizes.indexOf(size)
    sections.push(`<section${at ? ` class="s${at}"` : ''}>${inside.join('')}</section>`)
  }
  const shared = pictures.size ? `<svg class="shared" width="0" height="0"><defs>${[...pictures].map(([image, id]) => image.replace('<image', `<image id="${id}"`)).join('')}</defs></svg>` : ''
  if (!sizes.length) sizes.push(`${design.widthMm}mm ${design.heightMm}mm`)
  const sizeCss = sizes.map((size, at) => {
    const [width, height] = size.split(' ')
    return at
      ? `@page s${at}{size:${size};margin:0}\n.s${at}{page:s${at};width:${width};height:${height}}`
      : `@page{size:${size};margin:0}\nsection{width:${width};height:${height};overflow:hidden;break-after:page}`
  })
  const gridCss = grid
    ? `section{display:grid;align-content:start;box-sizing:border-box;padding:${grid.marginY}mm 0 0 ${grid.marginX}mm;grid-template-columns:repeat(${grid.cols},${grid.labelW}mm);grid-auto-rows:${grid.labelH}mm;gap:${grid.gapY}mm ${grid.gapX}mm}`
    : ''
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
body{margin:0;background:#fff;color:#000;font-family:Arial,sans-serif;print-color-adjust:exact;-webkit-print-color-adjust:exact}
${sizeCss.join('\n')}
section:last-child{break-after:auto}
${gridCss}
.label{position:relative;overflow:hidden}
.label>*{position:absolute;overflow:hidden}
.label svg{display:block}
.shared{position:absolute}
.qr,.whole{display:flex;align-items:center;justify-content:center}
@media screen{section{outline:1px dashed #cbd5e1;margin:6mm auto}}
</style></head><body>${shared}${sections.join('')}</body></html>`
}

// A picture that is in the design would make the page of many labels very large, so it is there once.
const onlyOnce = (html, pictures) =>
  html.replace(/<image href="data:[^>]*>/g, (image) => {
    if (!pictures.has(image)) pictures.set(image, `picture-${pictures.size}`)
    return `<use href="#${pictures.get(image)}"/>`
  })

// On a sheet a label keeps its size, unless it is too large for its place.
function pageInHtml(page, grid) {
  const scale = grid ? Math.min(1, grid.labelW / page.widthMm, grid.labelH / page.heightMm) : 1
  const image = pageSvg(page, { width: `${page.widthMm * scale}mm`, height: `${page.heightMm * scale}mm` })
  // `document.images` has no images from an SVG, and printing waits for those.
  const logos = page.parts.filter((part) => part.src && !part.src.startsWith('data:')).map((part) => `<img src="${escapeHtml(part.src)}" alt="" style="display:none">`)
  const [width, height] = grid ? [grid.labelW, grid.labelH] : [page.widthMm, page.heightMm]
  return `<div class="whole" style="width:${width}mm;height:${height}mm">${image}${logos.join('')}</div>`
}
