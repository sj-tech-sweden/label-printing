import { describe, expect, test } from 'vitest'
import {
  checkItems,
  checkLabels,
  convertDesign,
  createDesign,
  createElement,
  fieldsIn,
  isInMm,
  labelPages,
  labelRolls,
  normalizeElement,
  pageHtml,
  pageSvg,
  unprintableMm,
  PRESETS,
} from '../src/index.js'
import { fillIn } from '../src/text.js'

const content = {
  value: (element, item, parent) => item[element.source] ?? parent?.[element.source],
  logo: () => 'https://example.com/a"b.png',
  items: (element, item) => item[element.source],
}
const pages = (design, item = {}) => labelPages(createDesign(design), item, content)

describe('text with fields', () => {
  const fill = (text, values) => fillIn(text, (key) => values[key])

  test('mixes text and fields', () => {
    expect(fieldsIn('{name} · {place.name}')).toEqual(['name', 'place.name'])
    expect(fill('No {n}: {name}', { n: 0, name: 'Kick' })).toBe('No 0: Kick')
  })

  test('a field without a value takes a separator along, but no words', () => {
    expect(fill('{a} · {b} · {c}', { a: 'A', c: 'C' })).toBe('A · C')
    expect(fill('{a} · {b} · {c}', { c: 'C' })).toBe('C')
    expect(fill('{a} · {b} · {c}', { a: 'A' })).toBe('A')
    expect(fill('{a} · {b}', {})).toBe('')
    expect(fill('Shelf {a}', {})).toBe('Shelf')
  })
})

describe('elements', () => {
  test('get what is missing, and only what belongs to them', () => {
    const text = createElement({ kind: 'text', x: '3', bold: 'yes', nonsense: 1 })
    expect(text).toMatchObject({ x: 3, y: 0, size: 4, bold: false, fit: true, align: 'left' })
    expect(text).not.toHaveProperty('nonsense')
    expect(createElement({ kind: 'line' })).not.toHaveProperty('text')
    expect(createElement({ kind: 'line', h: 0 }).h).toBe(0)
    expect(createElement({ kind: 'toString' }).kind).toBe('text')
  })

  test('a repeated part holds no other repeated part', () => {
    const { elements } = createElement({ kind: 'repeat', elements: [{ kind: 'repeat' }, { kind: 'text', text: 'a' }] })
    expect(elements.map((element) => element.kind)).toEqual(['text'])
  })
})

describe('a repeated part', () => {
  const sockets = (count) => ({ box: 'AR2412', sockets: Array.from({ length: count }, (_, index) => ({ n: index + 1 })) })
  const repeat = { kind: 'repeat', id: 'r', source: 'sockets', x: 10, y: 2, w: 20, h: 25, elements: [{ kind: 'text', text: '{n} {box}', x: 1, y: 1, w: 18, h: 9 }] }
  const strip = { widthMm: 20, heightMm: 29, grow: 'width', elements: [{ kind: 'text', text: '{box}', x: 2, y: 2, w: 8, h: 25, rotate: 270 }, repeat] }

  test('makes the label as long as it needs, and can use the fields of the label', () => {
    const [page, ...more] = pages(strip, sockets(3))
    expect(more).toEqual([])
    expect(page.widthMm).toBe(10 + 3 * 20 + 2)
    const texts = page.parts.filter((part) => part.repeat && part.kind === 'text')
    expect(texts.map((part) => [part.x, part.value])).toEqual([[11, '1 AR2412'], [31, '2 AR2412'], [51, '3 AR2412']])
    expect(page.parts.filter((part) => part.kind === 'line')).toHaveLength(4)
  })

  test('goes on on the next label, with everything around it', () => {
    const long = pages(strip, sockets(60))
    expect(long.map((page) => page.parts.filter((part) => part.repeat && part.kind === 'text').length)).toEqual([49, 11])
    expect(long.every((page) => page.widthMm <= 1000 && page.parts[0].value === 'AR2412')).toBe(true)
    const fixed = pages({ ...strip, grow: '', widthMm: 62 }, sockets(5))
    expect(fixed.map((page) => page.widthMm)).toEqual([62, 62, 62])
  })

  test('pushes what comes after it, on a label that grows', () => {
    const after = { kind: 'line', x: 32, y: 2, w: 5, h: 25 }
    const [page] = pages({ ...strip, elements: [repeat, after] }, sockets(4))
    expect(page.parts.at(-1)).toMatchObject({ x: 92 })
    expect(page.widthMm).toBe(107)
  })

  test('can go down, and can be empty', () => {
    const [down] = pages({ widthMm: 62, heightMm: 20, grow: 'height', elements: [{ ...repeat, direction: 'down' }] }, sockets(3))
    expect(down).toMatchObject({ widthMm: 62, heightMm: 2 + 3 * 25 + 2 })
    expect(pages(strip, sockets(0))[0]).toMatchObject({ widthMm: 20 })
  })
})

test('a label that grows is as long as its text, and never shorter than its size', () => {
  const design = { widthMm: 25, heightMm: 29, grow: 'width', elements: [{ kind: 'text', text: '{name}', x: 2, y: 2, w: 150, h: 20, size: 5 }] }
  const [long] = pages(design, { name: 'A name that needs some room' })
  expect(long.widthMm).toBeCloseTo(4 + long.parts[0].fitted.width, 0)
  expect(pages(design, { name: 'A' })[0].widthMm).toBe(25)
})

describe('an SVG image of a label', () => {
  test('has safe text, and turned content', () => {
    const [page] = pages({ elements: [{ kind: 'text', text: '<b>', x: 1, y: 2, w: 5, h: 20, rotate: 90 }, { kind: 'logo' }] })
    const svg = pageSvg(page)
    expect(svg).toContain('width="62mm" height="29mm" viewBox="0 0 62 29"')
    expect(svg).toContain('matrix(0 1 -1 0 6 2)')
    expect(svg).not.toContain('<b>')
    expect(svg).not.toContain('a"b')
  })

  test('a barcode that can not be written is an error, or left out', () => {
    const [page] = pages({ elements: [{ kind: 'barcode', text: 'Högtalare' }] })
    expect(() => pageSvg(page)).toThrow(expect.objectContaining({ code: 'bad-barcode' }))
    expect(pageSvg(page, { skipBad: true })).toContain('<svg')
  })

  test('a sheet keeps the size of a label that fits', () => {
    const design = createDesign({ widthMm: 50, heightMm: 25, elements: [{ kind: 'line' }] })
    const html = pageHtml({ design, items: Array(25).fill({}), content, sheet: PRESETS['a4-3x8'] })
    expect(html.match(/<section/g)).toHaveLength(2)
    expect(html).toContain('width:63.5mm;height:33.9mm')
    expect(html).toContain('width="50mm" height="25mm"')
  })
})

describe('what to look out for', () => {
  const check = (element, margin) => checkLabels(pages({ elements: [{ id: 'a', ...element }] }), margin).map((found) => found.code)

  test('is found', () => {
    expect(check({ kind: 'barcode', text: 'MH-0001', x: 5, y: 5, w: 40 })).toEqual([])
    expect(check({ kind: 'barcode', text: 'MH-0001', x: 5, y: 5, w: 10 })).toEqual(['small-code'])
    expect(check({ kind: 'barcode', text: 'ö' })).toEqual(['bad-barcode'])
    expect(check({ kind: 'qrcode', text: 'https://example.com/a/long/address', w: 5, h: 5 })).toEqual(['small-code'])
    expect(check({ kind: 'text', text: 'Much too long for this box', w: 5 })).toEqual(['text-cut'])
    expect(check({ kind: 'qrcode', text: 'a', x: 55 })).toEqual(['outside'])
  })

  test('counts the edge that a printer can not reach', () => {
    const margin = unprintableMm({ widthMm: 62, heightMm: 29, grow: '' })
    expect(margin.x).toBeCloseTo(1.54, 1)
    expect(margin.y).toBeCloseTo(3.03, 1)
    expect(check({ kind: 'qrcode', text: 'a', x: 5, y: 1 }, margin)).toEqual(['outside'])
    expect(check({ kind: 'text', text: 'a', x: 5, y: 1, h: 20 }, margin)).toEqual([])
    expect(unprintableMm({ widthMm: 100, heightMm: 29, grow: 'width' })).toEqual({ x: 0, y: expect.closeTo(1.55, 1) })
    expect(unprintableMm({ widthMm: 33, heightMm: 44 })).toEqual({ x: 0, y: 0 })
  })
})

test('an older design becomes one in mm', () => {
  const old = {
    widthMm: 62,
    heightMm: 29,
    canvas: { width: 620, height: 290 },
    elements: [
      normalizeElement({ id: 'a', kind: 'field', source: 'name', x: 0, y: 0, w: 310, h: 20, fontSize: 40 }),
      normalizeElement({ id: 'b', kind: 'text', text: 'Hi', x: 310, y: 145 }),
      normalizeElement({ id: 'c', kind: 'barcode', source: 'code' }),
    ],
  }
  expect(isInMm(old)).toBe(false)
  const design = convertDesign(old)
  expect(isInMm(design)).toBe(true)
  const [name, text, code] = design.elements
  // The older ones are squeezed into what the printer can reach.
  expect(name).toMatchObject({ id: 'a', kind: 'text', text: '{name}', valign: 'top', x: expect.closeTo(1.54, 1), y: expect.closeTo(3.03, 1) })
  expect(name.h).toBe(name.size)
  expect(text).toMatchObject({ text: 'Hi', x: 31, y: 14.5 })
  expect(code).toMatchObject({ kind: 'barcode', text: '{code}' })
  expect(convertDesign(design)).toEqual(design)
})

test('the rolls to choose from', () => {
  const rolls = labelRolls()
  expect(rolls[0]).toMatchObject({ widthMm: 12, heightMm: 0 })
  expect(rolls).toContainEqual({ widthMm: 62, heightMm: 29, name: expect.stringContaining('DK-11209') })
  expect(rolls.filter((roll) => roll.widthMm === 62 && !roll.heightMm)).toHaveLength(1)
})

describe('line breaks', () => {
  const lines = (text, values = {}, more = {}) =>
    labelPages(createDesign({ elements: [{ kind: 'text', text, w: 50, h: 20, ...more }] }), values, { value: ({ source }, item) => item[source] })[0]
      .parts.flatMap((part) => part.fitted.lines.map((line) => line.text))

  test('begin a line, also when there is one line at most', () => {
    expect(lines('Example Rental\nStorage road 4')).toEqual(['Example Rental', 'Storage road 4'])
    expect(lines('One\n\nTwo')).toEqual(['One', '', 'Two'])
  })
  test('a line without values is left out, and a value stays on its line', () => {
    const text = '{name}\n{contact} · {phone}\n{street}'
    expect(lines(text, { name: 'Ada', phone: '123', street: 'Road\n4' })).toEqual(['Ada', '123', 'Road 4'])
    expect(lines(text, { name: 'Ada', street: 'Road 4' })).toEqual(['Ada', 'Road 4'])
  })
  test('the lines that are left are for what is long', () => {
    expect(lines('Ada\nA street with a name that is very long', {}, { lines: 3, size: 4, fit: false })).toHaveLength(3)
  })
})

describe('boxes, white letters and pictures', () => {
  const dot = 'data:image/png;base64,AAAA'
  const codes = (elements) => checkLabels(pages({ elements }), { x: 1, y: 1 }).map(({ code }) => code)

  test('get what is missing, and a picture is never loaded from somewhere else', () => {
    expect(createElement({ kind: 'box' })).toMatchObject({ w: 40, h: 15, stroke: 0.5, fill: false, radius: 0 })
    expect(createElement({ kind: 'picture', src: dot, photo: true })).toMatchObject({ src: dot, photo: true })
    expect(createElement({ kind: 'picture', src: 'https://example.com/a.png' }).src).toBe('')
    expect(pages({ elements: [{ kind: 'picture' }] })[0].parts).toEqual([])
  })

  test('are drawn', () => {
    const [page] = pages({ elements: [{ kind: 'box', x: 1, y: 2, w: 20, h: 10, stroke: 1, radius: 2 }, { kind: 'box', fill: true, radius: 2 }, { kind: 'text', text: 'A', invert: true, w: 30, h: 6 }, { kind: 'picture', src: dot }] })
    const svg = pageSvg(page)
    expect(svg).toContain('<rect x="0.5" y="0.5" width="19" height="9" rx="1.5" fill="none" stroke="#000" stroke-width="1"/>')
    expect(svg).toContain('<rect width="40" height="15" rx="2"/>')
    expect(svg).toContain('<rect width="30" height="6"/><g font-size="4" fill="#fff"')
    expect(svg).toContain(`<image href="${dot}" width="20" height="20"/>`)
    expect(pageSvg(page, { asPrinted: true })).toMatch(/<filter id="label-sharp".*<image [^>]*filter="url\(#label-sharp\)"/)
  })

  test('a frame may be around a code and a text, but nothing black may be behind them', () => {
    const box = { kind: 'box', x: 5, y: 3, w: 50, h: 22 }
    const code = { kind: 'qrcode', text: 'A', x: 8, y: 5, w: 18, h: 18 }
    const text = { kind: 'text', text: 'Name', x: 30, y: 8, w: 20, h: 6 }
    expect(codes([box, code, text])).toEqual([])
    expect(codes([{ ...box, stroke: 4 }, code])).toEqual(['close-code'])
    expect(codes([{ ...box, fill: true }, code, text])).toEqual(['close-code', 'hidden'])
    expect(codes([{ ...box, fill: true }, { ...text, invert: true }])).toEqual([])
    expect(codes([{ ...text, invert: true }, { ...box, fill: true }])).toEqual(['hidden'])
  })

  test('a black area may go over the edge of what is printed, but not a frame', () => {
    const box = { kind: 'box', x: 0, y: 0, w: 62, h: 8 }
    expect(codes([{ ...box, fill: true }])).toEqual([])
    expect(codes([box])).toEqual(['outside'])
  })

  test('a frame around a label that grows becomes as long as the label', () => {
    const strip = (name) =>
      pages({ widthMm: 20, heightMm: 12, grow: 'width', elements: [{ id: 'box', kind: 'box', x: 1, y: 1, w: 18, h: 10 }, { kind: 'text', text: '{name}', x: 3, y: 3, w: 90, h: 6 }] }, { name })[0]
    const long = strip('A name that is longer than the label')
    expect(long.widthMm).toBeGreaterThan(60)
    expect(long.parts[0].w).toBeCloseTo(long.widthMm - 2)
    expect(long.widthMm).toBeCloseTo(3 + long.parts[1].fitted.width + 3, 0)
    expect(strip('A')).toMatchObject({ widthMm: 20, parts: [{ w: 18 }, {}] })
  })

  test('a picture is only once in a page of many labels', () => {
    const html = pageHtml({ design: createDesign({ elements: [{ kind: 'picture', src: dot }] }), items: [1, 2, 3], content })
    expect(html.split(dot)).toHaveLength(2)
    expect(html.match(/<use href="#picture-0"\/>/g)).toHaveLength(3)
  })
})

describe('more problems', () => {
  const codes = (elements, values = {}, margin) =>
    checkLabels(labelPages(createDesign({ elements }), values, { value: ({ source }, item) => item[source] }), margin).map(({ code }) => code)

  test('a value that is too long for a QR code, or that is missing', () => {
    expect(codes([{ kind: 'qrcode', text: '{link}' }], { link: 'x'.repeat(3000) })).toEqual(['bad-qrcode'])
    expect(codes([{ kind: 'barcode', text: '{code}' }])).toEqual(['no-value'])
  })
  test('something on top of a code', () => {
    const code = { kind: 'qrcode', text: 'A', x: 10, y: 3, w: 20, h: 20 }
    expect(codes([code, { kind: 'text', text: 'Name', x: 25, y: 8, w: 20, h: 6 }])).toEqual(['close-code'])
    expect(codes([code, { kind: 'text', text: 'Name', x: 32, y: 8, w: 20, h: 6 }])).toEqual([])
    // The box is on top of it, but the text is not
    expect(codes([code, { kind: 'text', text: 'Name', x: 5, y: 8, w: 50, h: 6, align: 'right' }])).toEqual([])
  })
  test('for many items, with the items that they are about', () => {
    const design = createDesign({ elements: [{ kind: 'barcode', text: '{code}', x: 5, y: 5 }] })
    const found = checkItems(design, [{ code: 'A' }, {}, { code: 'å' }, {}], { value: ({ source }, item) => item[source] })
    expect(found).toMatchObject([{ code: 'no-value', items: [1, 3] }, { code: 'bad-barcode', value: 'å', items: [2] }])
  })
})

test('a turned text is measured where it is', () => {
  const text = { kind: 'text', text: 'Name', x: 1, y: 5, w: 6, h: 20, size: 3, rotate: 90 }
  const pages = (more) => labelPages(createDesign({ elements: [{ ...text, ...more }] }), {}, {})
  // In the middle of its box, which reaches further than the printer
  expect(checkLabels(pages(), { x: 2, y: 3 })).toEqual([])
  expect(checkLabels(pages({ valign: 'bottom' }), { x: 2, y: 3 })).toMatchObject([{ code: 'outside' }])
})
