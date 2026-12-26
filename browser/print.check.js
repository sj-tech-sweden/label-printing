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
