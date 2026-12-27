// Text in a design that is measured in mm: the fields in it, and how it fits in its box.

export const FONT = 'Arial, "Liberation Sans", Helvetica, sans-serif'
// Of the size of the text: from the top of a line to the feet of its letters, and from one line to the next.
export const BASELINE = 0.81
const LINE_HEIGHT = 1.15
// Smaller text is hard to read on a label, so a text is cut instead of shrunk further.
const SMALLEST_MM = 1.5

const ONLY_SEPARATOR = /^[\s·•|,;:/–—-]+$/

/** The keys of the fields in a text: `{name} · {place}` has `name` and `place`. */
export const fieldsIn = (text) => [...String(text ?? '').matchAll(/\{([^{}]+)\}/g)].map((match) => match[1])

/** Puts values in a text. A field without a value takes the separator beside it along, or the line that it is alone on. */
export function fillIn(text, valueOf) {
  return String(text ?? '')
    .split('\n')
    .map((line) => ({ line, filled: fillInLine(line, valueOf) }))
    .filter(({ line, filled }) => filled || !fieldsIn(line).length)
    .map(({ filled }) => filled)
    .join('\n')
    .trim()
}

function fillInLine(line, valueOf) {
  const parts = line
    .split(/(\{[^{}]+\})/)
    .filter(Boolean)
    .map((part) => {
      const [field] = fieldsIn(part)
      return field === undefined ? { text: part } : { field, text: String(valueOf(field) ?? '').trim() }
    })
  const dropSeparator = (part) => {
    if (!part || part.field !== undefined || !ONLY_SEPARATOR.test(part.text)) return false
    part.text = ''
    return true
  }
  parts.forEach((part, index) => {
    if (part.field !== undefined && !part.text) dropSeparator(parts[index - 1]) || dropSeparator(parts[index + 1])
  })
  return parts.map((part) => part.text).join('').replace(/\s+/g, ' ').trim()
}

const MEASURE_AT = 100
let ctx

/** How wide a text is, in the unit of `size`. */
export function textWidth(text, size, bold) {
  ctx ??= globalThis.document?.createElement('canvas').getContext?.('2d') ?? null
  // Without a canvas, as in a test, a guess is good enough.
  if (!ctx) return text.length * size * (bold ? 0.6 : 0.55)
  ctx.font = `${bold ? 'bold ' : ''}${MEASURE_AT}px ${FONT}`
  return (ctx.measureText(text).width * size) / MEASURE_AT
}

/** The lines of a text when no line may be wider than `width`, as far as it can be split between words. */
function greedyLine(text, size, bold, width, most) {
  const lines = ['']
  for (const word of text.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`.trim()
    if (lines.length >= most || !lines.at(-1) || textWidth(longer, size, bold) <= width) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}

/** The same number of lines, but as equally long as possible: no single letter is left for the last one. */
function wrapLine(text, size, bold, width, most) {
  let lines = greedyLine(text, size, bold, width, most)
  const widest = (each) => Math.max(...each.map((line) => textWidth(line, size, bold)))
  if (lines.length < 2 || widest(lines) > width) return lines
  for (;;) {
    const narrower = greedyLine(text, size, bold, widest(lines) - 0.001, most)
    if (narrower.length > lines.length || widest(narrower) >= widest(lines)) return lines
    lines = narrower
  }
}

/** A line that the user began stays one. Each is split further as long as there may be more lines. */
function wrap(text, size, bold, width, most) {
  const own = text.split('\n')
  const lines = []
  own.forEach((line, index) => {
    const left = most - lines.length - (own.length - index - 1)
    lines.push(...wrapLine(line, size, bold, width, Math.max(1, left)))
  })
  return lines
}

function cutLine(line, size, bold, width) {
  if (textWidth(line, size, bold) <= width) return line
  let cut = line
  while (cut && textWidth(`${cut}…`, size, bold) > width) cut = cut.slice(0, -1)
  return cut ? `${cut.trimEnd()}…` : ''
}

export const blockHeight = (lines, size) => size * (1 + (lines - 1) * LINE_HEIGHT)

/**
 * Fits a text in a box: `{ lines: [{ text, y }], size, width, cut }`, where `y` is where the feet of the letters stand and
 * `width` is that of the widest line. With `fit` it shrinks when it needs to. What still doesn't fit is cut.
 */
export function fitText(text, { size, bold, fit, lines: most = 1, align, valign }, width, height) {
  if (!text) return { lines: [], size, width: 0, cut: false }
  const smallest = fit ? Math.min(size, SMALLEST_MM) : size
  let used = fit ? Math.max(smallest, Math.min(size, height)) : size
  let lines
  for (;;) {
    lines = wrap(text, used, bold, width, most)
    const fits = lines.every((line) => textWidth(line, used, bold) <= width + 0.01)
    if ((fits && (lines.length === 1 || blockHeight(lines.length, used) <= height + 0.01)) || used <= smallest) break
    used = Math.max(smallest, used * 0.98)
  }
  const shown = lines.map((line) => cutLine(line, used, bold, width + 0.01))
  const free = height - blockHeight(lines.length, used)
  const top = valign === 'top' ? 0 : valign === 'bottom' ? free : free / 2
  return {
    lines: shown.map((line, index) => ({ text: line, y: top + used * (BASELINE + index * LINE_HEIGHT) })),
    x: align === 'center' ? width / 2 : align === 'right' ? width : 0,
    size: used,
    width: Math.max(...shown.map((line) => textWidth(line, used, bold))),
    cut: shown.some((line, index) => line !== lines[index]),
  }
}
