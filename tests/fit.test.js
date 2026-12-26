import { describe, expect, test } from 'vitest'
import { checkLabels, createDesign, fitDesign, labelPages, readyDesigns, unprintableMm } from '../src/index.js'

const texts = { title: '{name}', code: '{tag}', details: '{place}', more: '{serial}', owner: '{company}', contact: '{phone}', logo: 'main' }
const item = { name: 'Moving light 300 W', tag: 'LGT-0042', place: 'Shelf B3', serial: 'A81-2207', company: 'Example Rental', phone: '08-123 45 67' }
const content = { value: (element, of) => of[element.source], logo: () => 'logo.png', items: (element, of) => of[element.source] }
const ready = Object.fromEntries(readyDesigns(texts).map(({ key, design }) => [key, design]))
const problems = (design) => checkLabels(labelPages(design, item, content), unprintableMm(design)).map(({ code }) => code)
const byKind = (design, kind) => design.elements.filter((element) => element.kind === kind)

describe('ready-made designs', () => {
  test.each(Object.entries(ready))('%s is whole on the label and can be scanned', (_key, design) => {
    expect(problems(design)).toEqual([])
  })

  test('never have both a QR code and a barcode', () => {
    for (const design of Object.values(ready)) expect(byKind(design, 'qrcode').length + byKind(design, 'barcode').length).toBeLessThan(2)
  })

  test('leave out what the app has no text for', () => {
    const few = readyDesigns({ title: '{name}', code: '{tag}' })
    expect(few.map(({ key }) => key)).not.toContain('owner')
    const all = few.flatMap(({ design }) => design.elements)
    expect(all.some((element) => element.kind === 'logo' || element.text === '')).toBe(false)
  })

  test('hold a link in the QR code when there is one', () => {
    const linked = readyDesigns({ ...texts, link: 'https://example.com/{tag}' }).map(({ design }) => design)
    expect(new Set(linked.flatMap((design) => byKind(design, 'qrcode')).map((code) => code.text))).toEqual(new Set(['https://example.com/{tag}']))
    expect(new Set(linked.flatMap((design) => byKind(design, 'barcode')).map((code) => code.text))).toEqual(new Set(['{tag}']))
  })
})

describe('a design on another size', () => {
  const sizes = [
    { widthMm: 62, heightMm: 29 },
    { widthMm: 100, heightMm: 62 },
    { widthMm: 62, heightMm: 100 },
    { widthMm: 90, heightMm: 29 },
    { widthMm: 29, heightMm: 90 },
    { widthMm: 87, heightMm: 17 },
    { widthMm: 29, heightMm: 29, grow: 'width' },
    { widthMm: 62, heightMm: 30, grow: 'height' },
  ]
  // The ones with little on them fit on everything. A lot on a small label is too small to scan, and the user is told.
  const cases = ['standard', 'qr', 'text', 'owner', 'sign', 'small', 'long', 'strip'].flatMap((key) => sizes.map((size) => [key, size]))

  test.each(cases)('%s on %o stays whole, with every element', (key, size) => {
    const [page] = labelPages(ready[key], item, content)
    const fitted = fitDesign(ready[key], size, page[`${ready[key].grow}Mm`])
    expect(fitted).toMatchObject({ grow: '', ...size, ...(size.grow && { widthMm: expect.any(Number), heightMm: expect.any(Number) }) })
    expect(problems(fitted)).toEqual([])
    expect(fitted.elements.map(({ id, text }) => [id, text])).toEqual(ready[key].elements.map(({ id, text }) => [id, text]))
    for (const code of byKind(fitted, 'qrcode')) expect(code.w).toBeCloseTo(code.h, 1)
  })

  test('the same size changes nothing', () => {
    expect(fitDesign(ready.standard, { widthMm: 62, heightMm: 29 })).toEqual(ready.standard)
  })

  test('the QR code goes beside the rest on a long label, and under each other on an upright one', () => {
    const wide = fitDesign(ready.upright, { widthMm: 87, heightMm: 17 })
    const [code] = byKind(wide, 'qrcode')
    expect(byKind(wide, 'text').every((text) => text.x + text.w < code.x)).toBe(true)
    const high = fitDesign(ready.standard, { widthMm: 29, heightMm: 90 })
    const inOrder = [...high.elements].sort((a, b) => a.y - b.y)
    inOrder.slice(1).forEach((element, index) => expect(element.y).toBeGreaterThanOrEqual(inOrder[index].y + inOrder[index].h))
  })

  test('the sockets keep their spacing on another roll', () => {
    const strip = createDesign({
      widthMm: 25,
      heightMm: 29,
      grow: 'width',
      elements: [{ kind: 'repeat', source: 'sockets', x: 5, y: 2.5, w: 20, h: 24, elements: [{ kind: 'text', text: '1', x: 1, y: 2, w: 18, h: 10, size: 5 }] }],
    })
    const [repeat] = fitDesign(strip, { widthMm: 25, heightMm: 62, grow: 'width' }).elements
    expect(repeat.w).toBe(20)
    expect(repeat.h).toBeGreaterThan(50)
    expect(repeat.elements[0]).toMatchObject({ x: 1, w: 18 })
    expect(repeat.elements[0].size).toBeGreaterThan(9)
  })

  test('something turned, and thin lines, stay as they are', () => {
    const flag = fitDesign(ready.flag, { widthMm: 62, heightMm: 29 })
    expect(flag.elements.map((element) => element.rotate)).toEqual(ready.flag.elements.map((element) => element.rotate))
    expect(byKind(flag, 'line')[0].w).toBe(0.2)
    expect(problems(flag)).toEqual([])
  })
})
