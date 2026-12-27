// Designs that any app can start from.
import { createDesign } from './design.js'

const bold = { bold: true }
const text = (value, x, y, w, h, size, more) => ({ kind: 'text', text: value, x, y, w, h, size, ...more })
const barcode = (value, x, y, w, h) => ({ kind: 'barcode', text: value, x, y, w, h })
const qrcode = (value, x, y, side) => ({ kind: 'qrcode', text: value, x, y, w: side, h: side })

/**
 * Ready-made designs in mm: `{ key, design }`. The app gives the texts, with its own fields in them, and a name for each
 * key. A design that needs a text that isn't given is left out.
 * Each has a QR code or a barcode, never both.
 * @param {object} texts
 * @param {string} texts.title What the item is called, such as `{name}`
 * @param {string} texts.code What identifies it and is easy to scan, such as `{asset_tag}`
 * @param {string} [texts.link] What the QR codes hold. Without it they hold the code.
 * @param {string} [texts.details] Such as `{category} · {place}`
 * @param {string} [texts.more] One more line, for the large ones
 * @param {string} [texts.owner] Whose it is, such as `{company}`
 * @param {string} [texts.contact] Where the owner can be reached
 * @param {string} [texts.logo] The `source` of a logo
 */
export function readyDesigns({ title, code, link = code, details = '', more = '', owner = '', contact = '', logo = '' }) {
  const second = details ? `${code} · ${details}` : code
  const picture = (x, y, w, h) => (logo ? [{ kind: 'logo', source: logo, x, y, w, h }] : [])
  const designs = {
    // For most things
    standard: {
      widthMm: 62,
      heightMm: 29,
      elements: [text(title, 27, 3.5, 32, 11, 4.8, { ...bold, lines: 2 }), text(code, 27, 15, 32, 5.5, 4.8), text(details, 27, 21.5, 32, 4, 3), qrcode(link, 3, 3.5, 22)],
    },
    qr: { widthMm: 62, heightMm: 29, elements: [text(code, 27, 3.5, 32, 22, 9, { ...bold, lines: 2 }), qrcode(link, 3, 3.5, 22)] },
    barcode: { widthMm: 62, heightMm: 29, elements: [text(title, 3, 3.5, 56, 5.5, 4.5, bold), barcode(code, 3, 9.5, 56, 11), text(code, 3, 21, 56, 4.5, 4, { align: 'center' })] },
    // To read from far away
    text: { widthMm: 62, heightMm: 29, elements: [text(code, 3, 4, 56, 13, 13, { ...bold, align: 'center' }), text(title, 3, 18, 56, 7, 5, { align: 'center' })] },
    // Whose it is, for things that leave the house
    owner: owner && {
      widthMm: 62,
      heightMm: 29,
      elements: [text(owner, 3, 3.5, 37, 6, 5, bold), text(contact, 3, 10, 37, 4, 3), text(title, 3, 15.5, 37, 4.5, 3.5), text(code, 3, 20.5, 37, 5, 4.5, bold), qrcode(link, 42, 6, 17)],
    },
    large: {
      widthMm: 100,
      heightMm: 62,
      elements: [text(title, 5, 5, 54, 18, 8, { ...bold, lines: 2 }), text(code, 5, 25, 54, 9, 8), text(details, 5, 37, 54, 5, 4), text(more, 5, 43, 54, 5, 4), qrcode(link, 62, 5, 33), ...picture(62, 41, 33, 16)],
    },
    largeBarcode: {
      widthMm: 100,
      heightMm: 62,
      elements: [
        text(title, 5, 5, logo ? 62 : 90, 16, 7.5, { ...bold, lines: 2 }),
        ...picture(70, 5, 25, 16),
        text([details, more].filter(Boolean).join(' · '), 5, 23, 90, 5, 4),
        barcode(code, 5, 30, 90, 18),
        text(code, 5, 49, 90, 8, 7, { align: 'center' }),
      ],
    },
    sign: { widthMm: 100, heightMm: 62, elements: [text(title, 4, 4, 92, 26, 16, { ...bold, align: 'center', lines: 2 }), text(code, 4, 35, 60, 20, 12), qrcode(link, 70, 33, 25)] },
    // Upright, for a case or a shelf
    upright: {
      widthMm: 62,
      heightMm: 100,
      elements: [...picture(16, 4, 30, 10), text(title, 3, 16, 56, 15, 6.5, { ...bold, align: 'center', lines: 2 }), qrcode(link, 11, 32, 40), text(code, 3, 74, 56, 9, 8, { ...bold, align: 'center' }), text(details, 3, 84, 56, 5, 4, { align: 'center' })],
    },
    // The name stands out: white on black
    banner: { widthMm: 62, heightMm: 29, elements: [text(title, 27, 3.5, 32, 11, 4.8, { ...bold, lines: 2, align: 'center', invert: true }), text(code, 27, 15, 32, 5.5, 4.8, bold), text(details, 27, 21.5, 32, 4, 3), qrcode(link, 3, 3.5, 22)] },
    framed: {
      widthMm: 100,
      heightMm: 62,
      elements: [
        { kind: 'box', x: 3, y: 3, w: 94, h: 56, stroke: 1, radius: 3 },
        text(title, 7, 6, 86, 20, 9, { ...bold, align: 'center', lines: 2 }),
        { kind: 'line', x: 3, y: 28, w: 94, h: 0.5 },
        text(code, 7, 31, 54, 10, 9, bold),
        text(details, 7, 43, 54, 5, 4),
        text(more, 7, 49, 54, 5, 4),
        qrcode(link, 66, 30.5, 26),
      ],
    },
    // Small things
    small: { widthMm: 24, heightMm: 24, elements: [qrcode(link, 4.5, 2.5, 15), text(code, 3, 18, 18, 3.5, 3, { ...bold, align: 'center' })] },
    // As long as they need to be
    long: { widthMm: 40, heightMm: 29, grow: 'width', elements: [qrcode(link, 2.5, 3.5, 22), text(title, 27, 4, 120, 10, 8, bold), text(second, 27, 16, 120, 8, 6)] },
    strip: { widthMm: 25, heightMm: 12, grow: 'width', elements: [qrcode(link, 1.5, 1.5, 9), text(title, 12, 1.5, 90, 5, 4, bold), text(code, 12, 7, 90, 3.5, 3)] },
    // Around a cable: folded in the middle, it can be read from both sides.
    flag: {
      widthMm: 90,
      heightMm: 29,
      elements: [
        ...[0, 180].flatMap((rotate) => {
          const x = rotate ? 53 : 5
          return [text(title, x, rotate ? 15.5 : 3.5, 32, 10, 5, { ...bold, lines: 2, rotate, align: 'center' }), text(code, x, rotate ? 5 : 15.5, 32, 9, 5, { rotate, align: 'center' })]
        }),
        { kind: 'line', x: 45, y: 4, w: 0.2, h: 21 },
      ],
    },
  }
  return Object.entries(designs)
    .filter(([, design]) => design)
    .map(([key, design]) => ({ key, design: createDesign({ ...design, elements: design.elements.filter((element) => element.text !== '') }) }))
}
