import { createHash } from 'node:crypto'
import { DEVICES, MEDIA } from '@thermal-label/brother-ql-core'
import { WebBrotherQLPrinter } from '@thermal-label/brother-ql-web'
import { describe, expect, test } from 'vitest'
import { encodeLabel } from '../src/encode.js'
import oldModels from './fixtures/old-models.json' with { type: 'json' }
import { bytesFromLibrary, testImage } from './helpers.js'

const hex = (bytes) => Buffer.from(bytes).toString('hex')

// Written with the patched library that Stockwire Rental and Stagewire used, which prints on a QL-560.
// Don't change it without trying the new bytes on a printer.
describe('the oldest models get the bytes that are known to print', () => {
  test.each(oldModels)('$model, roll $media, turned $rotate', (known) => {
    const image = testImage(known.width, known.height)
    const bytes = encodeLabel(image, MEDIA[known.media], DEVICES[known.model], { rotate: known.rotate })
    expect(hex(bytes.slice(200, 240))).toBe(known.head)
    expect(bytes.length).toBe(known.length)
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(known.sha256)
  })
})

describe('newer models get the bytes of the library', () => {
  test.each([
    ['QL_820NWBc', 259, 696, 120, 0],
    ['QL_820NWBc', 251, 696, 120, 0],
    ['QL_800', 274, 271, 696, 90],
    ['QL_720NW', 258, 306, 80, 0],
    ['PT_P900W', 406, 320, 80, 0],
  ])('%s, roll %i', async (model, id, width, height, rotate) => {
    const image = testImage(width, height)
    // the library sends too short rows for some die-cut rolls, so compare with full ones
    const media = id === 274 ? { ...MEDIA[id], rightMarginPins: 24 } : MEDIA[id]
    const expected = await bytesFromLibrary(WebBrotherQLPrinter, DEVICES[model], image, media, { rotate })
    expect(hex(encodeLabel(image, MEDIA[id], DEVICES[model], { rotate }))).toBe(hex(expected))
  })
})

test.each(['QL_560', 'QL_820NWBc'])('%s leaves out the cut when asked to', (model) => {
  const make = (cut) => hex(encodeLabel(testImage(696, 8), MEDIA[259], DEVICES[model], { cut }))
  expect(make(true)).toContain('1b694d40')
  expect(make(true)).toContain('1b694b08')
  expect(make(false)).toContain('1b694d00')
  expect(make(false)).toContain('1b694b00')
})
