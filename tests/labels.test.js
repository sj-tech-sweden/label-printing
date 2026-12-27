import { DEVICES, MEDIA } from '@thermal-label/brother-ql-core'
import { describe, expect, test } from 'vitest'
import { PRESETS, barcodeSvg, createDesign, designSize, getPreset, normalizeElement, pageHtml, qrSvg } from '../src/index.js'
import { drawBarcode } from '../src/codes.js'
import { continuousMedia, layOut, mediaForSize } from '../src/media.js'

const ql = DEVICES.QL_560.engines[0]

describe('rolls', () => {
  test('a label finds its die-cut roll in either direction', () => {
    expect(mediaForSize(62, 29, ql).id).toBe(274)
    expect(mediaForSize(29, 62, ql).id).toBe(274)
    expect(mediaForSize(38, 90, ql).id).toBe(272)
  })

  test('another length uses the continuous roll in one colour', () => {
    expect(mediaForSize(62, 45, ql).id).toBe(259)
    expect(mediaForSize(45, 62, ql).id).toBe(259)
    expect(continuousMedia(62, ql).id).toBe(259)
    expect(mediaForSize(33, 44, ql)).toBeNull()
  })

  test('a P-touch finds its tape', () => {
    const pt = DEVICES.PT_P900W.engines[0]
    expect(continuousMedia(24, pt).tapeSystem).toBe('tze')
    expect(layOut(continuousMedia(24, pt), pt, 24, 50).height).toBe(Math.round((50 / 25.4) * pt.dpi))
  })
})

describe('how a label lies on the roll', () => {
  test('a die-cut label is filled, and turned when it lies the other way', () => {
    expect(layOut(MEDIA[274], ql, 62, 29)).toMatchObject({ rotate: 0, width: 696, height: 271 })
    expect(layOut(MEDIA[272], ql, 90, 38)).toMatchObject({ rotate: 90, width: 991, height: 413 })
    expect(layOut(MEDIA[272], ql, 38, 90)).toMatchObject({ rotate: 0, width: 413, height: 991 })
  })

  test('a continuous roll gives a label its own length', () => {
    expect(layOut(MEDIA[259], ql, 62, 100)).toMatchObject({ rotate: 0, width: 696, height: 1181 })
    expect(layOut(MEDIA[259], ql, 100, 62)).toMatchObject({ rotate: 90, width: 1181, height: 696 })
  })

  test('a narrower label keeps its size, in the middle of the roll', () => {
    expect(layOut(MEDIA[259], ql, 50, 25).area).toEqual({ x: 52, y: 0, width: 591, height: 295 })
  })
})

describe('designs', () => {
  test('sizes', () => {
    expect(getPreset('38x90')).toMatchObject({ labelW: 38, labelH: 90 })
    expect(getPreset('nothing').key).toBe('62x29')
    expect(getPreset(null).key).toBe('62x29')
    expect(getPreset('toString').key).toBe('62x29')
  })

  test('the canvas says which way the label lies, whatever its resolution', () => {
    expect(designSize({ width: 732, height: 343 }, PRESETS['62x29'])).toEqual({ widthMm: 62, heightMm: 29 })
    expect(designSize({ width: 234, height: 110 }, PRESETS['62x29'])).toEqual({ widthMm: 62, heightMm: 29 })
    expect(designSize({ width: 110, height: 234 }, PRESETS['62x29'])).toEqual({ widthMm: 29, heightMm: 62 })
    expect(designSize({ width: 378, height: 189 }, PRESETS['62x100']).widthMm).toBeCloseTo(100, 0)
  })

  test('an element at the edge stays there', () => {
    expect(normalizeElement({ x: 0, y: 0 })).toMatchObject({ x: 0, y: 0, kind: 'field', w: 140 })
  })
})

describe('codes', () => {
  test('an empty value gives nothing', () => {
    expect(barcodeSvg('')).toBe('')
    expect(qrSvg(null)).toBe('')
  })

  test('a value that a barcode can not hold is an error with a code', () => {
    expect(() => barcodeSvg('Högtalare')).toThrow(expect.objectContaining({ code: 'bad-barcode' }))
  })

  test('a barcode keeps the empty space that a scanner needs', () => {
    const svg = barcodeSvg('MH-0001')
    const size = Number(/viewBox="0 0 (\d+) 1"/.exec(svg)[1])
    const bars = [...svg.matchAll(/M(\d+) 0h(\d+)/g)].map(([, x, width]) => [Number(x), Number(width)])
    expect(bars[0][0]).toBe(10)
    expect(size - bars.at(-1)[0] - bars.at(-1)[1]).toBe(10)
  })

  // Tried with a barcode reader: with whole dots it can't read bars thinner than 2 dots, with grey edges it can.
  test('bars end on whole dots, but not in a barcode that is too small for it', () => {
    const edges = (width) => {
      const drawn = []
      drawBarcode({ fillRect: (x, _y, w) => drawn.push(x, x + w) }, 'MH-0001', 0, 0, width, 50)
      return drawn
    }
    const modules = Number(/viewBox="0 0 (\d+)/.exec(barcodeSvg('MH-0001'))[1])
    expect(edges(modules * 2.3).every(Number.isInteger)).toBe(true)
    expect(edges(modules * 1.6).every(Number.isInteger)).toBe(false)
  })

  test('numbers work', () => {
    expect(barcodeSvg(12345)).toContain('<path')
    expect(qrSvg(12345)).toContain('<path')
  })
})

describe('the page for any printer', () => {
  const design = {
    widthMm: 62,
    heightMm: 29,
    canvas: { width: 620, height: 290 },
    elements: [normalizeElement({ kind: 'field', source: 'name', x: 100, y: 50 }), normalizeElement({ kind: 'logo' })],
  }
  const content = { value: (element, item) => item[element.source], logo: () => 'https://example.com/a"b.png' }

  test('has one label on each page, in mm, with safe text', () => {
    const html = pageHtml({ design, items: [{ name: '<b>1</b>' }, { name: '2' }], content, title: 'A & B' })
    expect(html).toContain('size:62mm 29mm')
    expect(html.match(/<section>/g)).toHaveLength(2)
    expect(html).toContain('left:10mm;top:5mm')
    expect(html).not.toContain('<b>1')
    expect(html).not.toContain('a"b')
    expect(html).toContain('<title>A &#38; B</title>')
  })

  test('fills sheets', () => {
    const items = Array.from({ length: 25 }, (_, i) => ({ name: i }))
    const html = pageHtml({ design, items, content, sheet: PRESETS['a4-3x8'] })
    expect(html.match(/<section>/g)).toHaveLength(2)
    expect(html).toContain('size:210mm 297mm')
    expect(html).toContain('width:63.5mm;height:33.9mm')
  })
})

test('the labels of a sheet are in the middle of the paper, and the first can be left out', () => {
  for (const { cols, rows, labelW, labelH, gapX, marginX, marginY } of Object.values(PRESETS).filter(({ mode }) => mode === 'grid')) {
    expect(2 * marginX + cols * labelW + (cols - 1) * gapX).toBeCloseTo(210, 1)
    expect(2 * marginY + rows * labelH).toBeCloseTo(297, 1)
  }
  const design = createDesign({ widthMm: 63.5, heightMm: 33.9, elements: [{ kind: 'text', text: 'A' }] })
  const html = pageHtml({ design, items: [1], content: {}, sheet: PRESETS['a4-3x8'], copies: 3, skip: 22 })
  expect(html.match(/<div><\/div>/g)).toHaveLength(22)
  expect(html.match(/class="whole"/g)).toHaveLength(3)
  expect(html.match(/<section/g)).toHaveLength(2)
})
