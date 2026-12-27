import { expect, test } from '@playwright/test'
import { installPrinter, isBlack, readRows } from './printer.js'

const QL_560 = 0x2027

async function open(page, roll, productId = QL_560) {
  await page.addInitScript(installPrinter, { productId, ...roll })
  await page.goto('/')
}

const sentLabels = async (page) => readRows(await page.evaluate(() => window.pretend.sent))
const log = (page) => page.getByRole('status')

function blackShare(rows, left, top, right, bottom) {
  let black = 0
  for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) black += isBlack(rows, x, y)
  return black / ((right - left) * (bottom - top))
}

test('connects, reads the roll and prints one job for each label', async ({ page }) => {
  await open(page, { widthMm: 62, lengthMm: 29 })
  await page.getByLabel('Design').selectOption('canvas')
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(log(page)).toContainText('"model": "QL-560"')
  await expect(log(page)).toContainText('"heightMm": 29')
  await page.getByRole('button', { name: 'Print two labels' }).click()
  await expect(log(page)).toContainText('"count": 2')
  const labels = await sentLabels(page)
  expect(labels.map((rows) => rows.length)).toEqual([271, 271])
  // the logo, a triangle, is at the top right and points up
  expect(blackShare(labels[0], 522, 14, 661, 68)).toBeGreaterThan(0.2)
  // and the text is at the top left
  expect(blackShare(labels[0], 35, 14, 300, 68)).toBeGreaterThan(0.05)
})

test('the frame comes out the right way up, and is turned on a roll that lies the other way', async ({ page }) => {
  await open(page, { widthMm: 62, lengthMm: 29 })
  await page.getByRole('button', { name: 'Connect' }).click()
  await page.getByRole('button', { name: 'Print a test frame' }).click()
  await expect(log(page)).toContainText('"count": 1')
  const [rows] = await sentLabels(page)
  expect(blackShare(rows, 2, 2, 40, 40)).toBe(1) // the block is at the top left
  expect(blackShare(rows, 645, 8, 685, 40)).toBe(0)
  expect(blackShare(rows, 8, 230, 40, 262)).toBe(0)

  await page.evaluate(() => Object.assign(window.pretend, { sent: [], widthMm: 29, lengthMm: 90 }))
  await page.evaluate(() => window.labels.printCalibration({ widthMm: 90, heightMm: 29 }))
  const [turned] = await sentLabels(page)
  expect(turned).toHaveLength(991)
  expect(blackShare(turned, 6 + 306 - 40, 2, 6 + 304, 40)).toBe(1) // a quarter turn clockwise
})

test('a printer that says nothing about its roll gets the roll of the design', async ({ page }) => {
  await open(page, { widthMm: 0, lengthMm: 0 })
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(log(page)).toContainText('"media": null')
  await page.evaluate(() => (window.pretend.silent = true))
  await page.getByRole('button', { name: 'Print a test frame' }).click()
  await expect(log(page)).toContainText('"count": 1')
  expect((await sentLabels(page))[0]).toHaveLength(271)
})

test('ready images are printed dot for dot in the middle of the roll', async ({ page }) => {
  await open(page, { widthMm: 62, lengthMm: 0 })
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(log(page)).toContainText('"continuous": true')
  const print = (width, widthMm) =>
    page.evaluate(
      async ([width, widthMm]) => {
        const canvas = Object.assign(document.createElement('canvas'), { width, height: 50 })
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, width, 50)
        ctx.fillStyle = '#000'
        ctx.fillRect(18, 0, 10, 50) // the first dots inside the printable width
        return window.labels.printImages([canvas.toDataURL()], { widthMm }).catch((error) => error.code)
      },
      [width, widthMm],
    )
  expect(await print(732, 62)).toEqual({ count: 1, errors: [] })
  const [rows] = await sentLabels(page)
  expect(rows).toHaveLength(50)
  expect(blackShare(rows, 12, 0, 22, 50)).toBe(1)
  expect(blackShare(rows, 22, 0, 708, 50)).toBe(0)
  expect(await print(342, 29)).toBe('wrong-media')
})

test('nothing is printed when one of the labels has a value that a barcode can not hold', async ({ page }) => {
  await open(page, { widthMm: 62, lengthMm: 29 })
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(log(page)).toContainText('QL-560')
  const code = await page.evaluate(() =>
    window.labels
      .printDesign({
        design: {
          widthMm: 62,
          heightMm: 29,
          canvas: { width: 620, height: 290 },
          elements: [window.labels.normalizeElement({ kind: 'barcode' })],
        },
        items: ['OK-1', 'Högtalare'],
        content: { value: (_element, item) => item },
      })
      .catch((error) => error.code),
  )
  expect(code).toBe('bad-barcode')
  expect(await page.evaluate(() => window.pretend.sent.filter((byte) => byte === 0x1a).length)).toBe(0)
})

test('errors of the printer come back, and unplugging is noticed', async ({ page }) => {
  await open(page, { widthMm: 62, lengthMm: 29 })
  await page.getByRole('button', { name: 'Print a test frame' }).click()
  await expect(log(page)).toContainText('not-connected')
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(log(page)).toContainText('QL-560')
  await page.evaluate(() => (window.pretend.error = 0x10))
  await page.getByRole('button', { name: 'Print a test frame' }).click()
  await expect(log(page)).toContainText('cover_open')
  await page.evaluate(() => window.unplug())
  await expect(log(page)).toContainText('The printer was disconnected')
  expect(await page.evaluate(() => window.labels.isConnected())).toBe(false)
})

test('a Brother printer that is no label printer is refused', async ({ page }) => {
  await open(page, { widthMm: 0, lengthMm: 0 }, 0x1234)
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(log(page)).toContainText('unsupported-printer')
})

test('any other printer gets a page of the size of the label', async ({ page, context }) => {
  await context.addInitScript(() => (window.print = () => (window.printed = true)))
  await page.goto('/')
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'another printer' }).click()])
  await expect(log(page)).toContainText('"count": 2')
  await expect(popup.locator('section')).toHaveCount(2)
  const pdf = (await popup.pdf({ preferCSSPageSize: true })).toString('latin1')
  expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(2)
  const [, width, height] = pdf.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/).map(Number)
  expect(width / 72 * 25.4).toBeCloseTo(62, 0)
  expect(height / 72 * 25.4).toBeCloseTo(29, 0)
})

test('a design in mm keeps its true size, also where the printer can not reach the edge', async ({ page }) => {
  await open(page, { widthMm: 62, lengthMm: 29 })
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(log(page)).toContainText('QL-560')
  const print = (size, elements) =>
    page.evaluate(
      ([size, elements]) =>
        window.labels.printDesign({
          design: window.labels.createDesign({ ...size, elements }),
          items: [null],
          content: { value: () => '' },
        }),
      [size, elements],
    )
  // 5 mm from the left and the top, where 1.6 and 3 mm can't be printed
  await print({ widthMm: 62, heightMm: 29 }, [{ kind: 'line', x: 5, y: 5, w: 20, h: 10 }])
  const [rows] = await sentLabels(page)
  expect(rows).toHaveLength(271)
  const [left, top] = [5 * 11.811 - 18, 5 * 11.811 - 36].map(Math.round)
  expect(blackShare(rows, left + 1, top + 1, left + 235, top + 117)).toBe(1)
  expect(blackShare(rows, left - 6, 0, left - 2, 271)).toBe(0)
  expect(blackShare(rows, 0, top + 121, 696, 271)).toBe(0)

  // one that is larger than the label in the printer would be cut
  await page.evaluate(() => (window.pretend.sent = []))
  await expect(print({ widthMm: 100, heightMm: 62 }, [{ kind: 'line', x: 10, y: 10, w: 40, h: 20 }])).rejects.toThrow("doesn't fit")
  expect(await sentLabels(page)).toEqual([])
})

test('a strip is as long as its sockets need, with the spacing that it says', async ({ page }) => {
  await open(page, { widthMm: 29, lengthMm: 0 })
  await page.getByLabel('Design').selectOption('strip')
  await page.getByRole('button', { name: 'Connect' }).click()
  await page.getByRole('button', { name: 'Print two labels' }).click()
  await expect(log(page)).toContainText('"count": 2')
  const strips = await sentLabels(page)
  // 9 mm to the first socket, 20 mm for each and 2.5 mm at the end
  const mm = (value) => Math.round(value * 11.811)
  expect(strips.map((rows) => rows.length)).toEqual([mm(111.5), mm(71.5)])
  // A quarter turn clockwise: what is to the left on the strip comes first. The lines go straight across the tape.
  const lines = strips[1].map((_row, y) => blackShare(strips[1], 40, y, 260, y + 1) > 0.95).flatMap((full, y) => (full ? [y] : []))
  const starts = lines.filter((y) => !lines.includes(y - 1))
  expect(starts).toHaveLength(4)
  starts.forEach((y, index) => expect(Math.abs(y - mm(8.9 + index * 20))).toBeLessThan(2))

  await page.evaluate(() => Object.assign(window.pretend, { widthMm: 29, lengthMm: 90 }))
  await page.getByRole('button', { name: 'Print two labels' }).click()
  await expect(log(page)).toContainText('wrong-media')
})

test('a long text shrinks, then goes on two lines or is cut', async ({ page }) => {
  await page.goto('/')
  const fit = (text, options) =>
    page.evaluate(
      ([text, options]) => {
        const { createDesign, labelPages } = window.labels
        const design = createDesign({ elements: [{ kind: 'text', text, w: 30, h: 8, size: 4, ...options }] })
        const { lines, size, cut, width } = labelPages(design, null, {})[0].parts[0].fitted
        return { lines: lines.map((line) => line.text), size, cut, width }
      },
      [text, options],
    )
  expect(await fit('Short', {})).toMatchObject({ lines: ['Short'], size: 4, cut: false })
  const shrunk = await fit('Moving light 300 W, white', {})
  expect(shrunk.size).toBeLessThan(4)
  expect(shrunk.size).toBeGreaterThan(2)
  expect(shrunk.width).toBeLessThanOrEqual(30)
  const two = await fit('Moving light 300 W', { lines: 2, bold: true })
  expect(two).toMatchObject({ lines: ['Moving', 'light 300 W'], cut: false })
  expect(two.size).toBeGreaterThan(3)
  const cut = await fit('Moving light 300 W, white', { fit: false })
  expect(cut).toMatchObject({ size: 4, cut: true })
  expect(cut.lines[0]).toMatch(/^Moving light.*…$/)
})

test('strips of different lengths get a page each of their own size on any other printer', async ({ page, context }) => {
  await context.addInitScript(() => (window.print = () => {}))
  await page.goto('/')
  await page.getByLabel('Design').selectOption('strip')
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'another printer' }).click()])
  await expect(log(page)).toContainText('"count": 2')
  const pdf = (await popup.pdf({ preferCSSPageSize: true })).toString('latin1')
  const widths = [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((box) => Math.round((box[1] / 72) * 25.4))
  expect(widths.sort()).toEqual([112, 72])
})

test('copies come after each other, tells how far it is, and can be stopped', async ({ page }) => {
  await open(page, { widthMm: 62, lengthMm: 29 })
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(log(page)).toContainText('QL-560')
  const print = (stopAt) =>
    page.evaluate(async (stopAt) => {
      const stop = new AbortController()
      const steps = []
      const { createDesign, printDesign } = window.labels
      const job = {
        design: createDesign({ elements: [{ kind: 'line', x: 5, y: 5, w: 20, h: 10 }, { kind: 'text', text: '{name}', x: 5, y: 16, w: 50, h: 8, size: 8 }] }),
        items: ['I', 'WWWWWW'],
        content: { value: (_element, item) => item },
        copies: 2,
        signal: stop.signal,
        onProgress: (sent, count) => {
          steps.push([sent, count])
          if (sent === stopAt) stop.abort()
        },
      }
      return printDesign(job).then(({ count }) => ({ steps, count }), ({ code, details }) => ({ steps, code, details }))
    }, stopAt)
  expect(await print()).toEqual({ count: 4, steps: [[1, 4], [2, 4], [3, 4], [4, 4]] })
  const labels = await sentLabels(page)
  expect(labels[1]).toEqual(labels[0])
  expect(labels[3]).toEqual(labels[2])
  expect(labels[2]).not.toEqual(labels[0])
  expect(await print(1)).toEqual({ steps: [[1, 4]], code: 'stopped', details: { sent: 1, count: 4 } })
})

test('the edges of letters are clean', async ({ page }) => {
  await open(page, { widthMm: 62, lengthMm: 29 })
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(log(page)).toContainText('QL-560')
  await page.evaluate(() =>
    window.labels.printDesign({
      design: window.labels.createDesign({ elements: [{ kind: 'text', text: 'Ill', x: 5, y: 5, w: 50, h: 18, size: 18, bold: true }] }),
      items: [null],
      content: {},
    }),
  )
  const [rows] = await sentLabels(page)
  // The sides of an upright letter are straight. Grey edges would jump between two dots.
  const edges = Array.from({ length: 60 }, (_, index) => {
    const line = Array.from({ length: 718 }, (_, x) => Number(isBlack(rows, x, 105 + index)))
    return line.flatMap((black, x) => (black !== line[x - 1] && x ? [x] : [])).join()
  })
  expect(new Set(edges).size).toBe(1)
})

test('frames, white letters and pictures come out as they should', async ({ page, context }) => {
  await context.addInitScript(() => (window.print = () => {}))
  await open(page, { widthMm: 62, lengthMm: 29 })
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(log(page)).toContainText('QL-560')
  const print = (kind) =>
    page.evaluate(async (kind) => {
      // The left half is light grey, the right half dark grey
      const canvas = Object.assign(document.createElement('canvas'), { width: 100, height: 100 })
      const ctx = canvas.getContext('2d')
      for (const [x, shade] of [[0, '#c0c0c0'], [50, '#404040']]) Object.assign(ctx, { fillStyle: shade }).fillRect(x, 0, 50, 100)
      const { createDesign, printDesign, printOnPaper } = window.labels
      const src = canvas.toDataURL()
      const design = createDesign({
        elements: [
          { kind: 'box', x: 4, y: 4, w: 20, h: 20, stroke: 1, radius: 3 },
          { kind: 'text', text: 'X', x: 26, y: 4, w: 14, h: 8, size: 8, align: 'center', invert: true },
          { kind: 'picture', src, x: 42, y: 4, w: 8, h: 8 },
          { kind: 'picture', src, x: 51, y: 4, w: 8, h: 8, photo: true },
        ],
      })
      return { usb: printDesign, paper: printOnPaper }[kind]({ design, items: [1, 2], content: {} })
    }, kind)
  await print('usb')
  const [rows] = await sentLabels(page)
  const share = (x, y, w, h) => blackShare(rows, ...[x * 11.811 - 18, y * 11.811 - 36, (x + w) * 11.811 - 18, (y + h) * 11.811 - 36].map(Math.round))
  expect(share(10, 4.2, 5, 0.6)).toBe(1)
  expect(share(6, 6, 16, 16)).toBe(0)
  expect(share(4, 4, 0.5, 0.5)).toBe(0) // the round corner
  expect(share(26.2, 4.2, 3, 7)).toBe(1)
  expect(share(30, 5, 6, 6)).toBeGreaterThan(0.4)
  expect(share(30, 5, 6, 6)).toBeLessThan(0.9)
  expect([share(42.3, 4.3, 3, 7), share(46.5, 4.3, 3, 7)]).toEqual([0, 1])
  expect(share(51.3, 4.3, 3, 7)).toBeGreaterThan(0.1)
  expect(share(51.3, 4.3, 3, 7)).toBeLessThan(0.5)

  const [popup] = await Promise.all([page.waitForEvent('popup'), print('paper')])
  await expect(popup.locator('section')).toHaveCount(2)
  const box = await popup.locator('section').nth(1).boundingBox()
  const seen = await popup.screenshot({ clip: { x: box.x + (46.5 * 96) / 25.4, y: box.y + (6 * 96) / 25.4, width: 8, height: 8 } })
  const colour = await page.evaluate(async (src) => {
    const image = Object.assign(new Image(), { src })
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return ctx.getImageData(4, 4, 1, 1).data[0]
  }, `data:image/png;base64,${seen.toString('base64')}`)
  expect(Math.abs(colour - 0x40)).toBeLessThan(6)
  const pdf = (await popup.pdf({ preferCSSPageSize: true })).toString('latin1')
  expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(2)
})
