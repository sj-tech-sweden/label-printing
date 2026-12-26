import * as labels from '../src/index.js'

const byId = (id) => document.getElementById(id)
const log = (value) => (byId('log').textContent = typeof value === 'string' ? value : JSON.stringify(value, null, 2))

const channels = ['Kick', 'Snare top', 'Hi-hat', '', 'Guitar amplifier left']
const sockets = (count) => channels.slice(0, count).map((channel, index) => ({ number: index + 1, channel }))
const items = [
  { name: 'Moving head 1', code: 'MH-0001', place: 'Shelf B3', sockets: sockets(5) },
  { name: 'Moving head 2', code: 'MH-0002', place: '', sockets: sockets(3) },
]
const logo = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><path d="M0 40L40 0l40 40z"/></svg>')}`
const content = { value: (element, item) => item[element.source], logo: () => logo, items: (element, item) => item[element.source] }

for (const { key } of Object.values(labels.PRESETS)) byId('size').add(new Option(key))
byId('size').add(new Option('29x90'))
const preset = () => labels.getPreset(byId('size').value)

const margin = 3.2
const deviceLabel = ({ labelW: widthMm, labelH: heightMm }) => {
  const [w, h] = [widthMm - 2 * margin, heightMm - 2 * margin]
  const code = Math.min(h * 0.75, w * 0.3)
  const left = w - code - 2
  return labels.createDesign({
    widthMm,
    heightMm,
    elements: [
      { kind: 'text', text: '{name}', x: margin, y: margin, w: left, h: h * 0.25, size: 5, bold: true },
      { kind: 'text', text: '{code} · {place}', x: margin, y: margin + h * 0.27, w: left, h: h * 0.17, size: 3 },
      { kind: 'barcode', text: '{code}', x: margin, y: margin + h * 0.5, w: left, h: h * 0.5 },
      { kind: 'qrcode', text: '{code}', x: margin + w - code, y: margin, w: code, h: code },
      { kind: 'logo', x: margin + w - code, y: margin + h * 0.8, w: code, h: h * 0.2 },
    ],
  })
}
const portStrip = () =>
  labels.createDesign({
    widthMm: 25,
    heightMm: 29,
    grow: 'width',
    elements: [
      { kind: 'text', text: '{name}', x: 2.5, y: 2.5, w: 6, h: 24, rotate: 270, align: 'center', bold: true, size: 3.5 },
      {
        kind: 'repeat',
        source: 'sockets',
        x: 9,
        y: 2.5,
        w: 20,
        h: 24,
        elements: [
          { kind: 'text', text: '{number}', x: 1, y: 1, w: 18, h: 10, size: 8, bold: true, align: 'center' },
          { kind: 'text', text: '{channel}', x: 1, y: 12, w: 18, h: 10, size: 3, lines: 2, align: 'center' },
        ],
      },
    ],
  })

const design = () => ({ mm: () => deviceLabel(preset()), strip: portStrip, canvas: withCanvas })[byId('design').value]()

function withCanvas() {
  const { labelW: widthMm, labelH: heightMm } = preset()
  const canvas = { width: widthMm * 10, height: heightMm * 10 }
  const [w, h] = [canvas.width, canvas.height]
  const elements = [
    { kind: 'field', source: 'name', x: 0.05 * w, y: 0.06 * h, w: 0.6 * w, h: 0.2 * h, fontSize: 0.07 * w },
    { kind: 'text', text: 'SJ-tech', x: 0.05 * w, y: 0.8 * h, w: 0.4 * w, h: 0.15 * h, fontSize: 0.05 * w },
    { kind: 'barcode', source: 'code', x: 0.05 * w, y: 0.35 * h, w: 0.55 * w, h: 0.35 * h },
    { kind: 'qrcode', source: 'code', x: 0.65 * w, y: 0.3 * h, w: 0.3 * w, h: 0.6 * h },
    { kind: 'logo', x: 0.75 * w, y: 0.05 * h, w: 0.2 * w, h: 0.2 * h },
  ].map(labels.normalizeElement)
  return { widthMm, heightMm, canvas, elements }
}

const sheet = () => (preset().mode === 'grid' ? preset() : undefined)
const preview = () => (byId('preview').srcdoc = labels.pageHtml({ design: design(), items, content, sheet: sheet() }))
byId('size').onchange = byId('design').onchange = preview
preview()

const cut = () => byId('cut').checked
const on = (id, action) =>
  (byId(id).onclick = async () => {
    try {
      log(await action())
    } catch (error) {
      log(`${error.code ?? error.name}: ${error.message}`)
    }
  })
on('connect', labels.connect)
on('status', labels.readStatus)
on('calibrate', () => labels.printCalibration({ ...design(), cut: cut() }))
on('print', () => labels.printDesign({ design: design(), items, content, cut: cut() }))
on('paper', () => labels.printOnPaper({ design: design(), items, content, sheet: sheet(), title: 'Labels' }))
labels.onDisconnect(() => log('The printer was disconnected'))
if (!labels.isSupported()) log('This browser has no WebUSB. Use Chrome or Edge.')
// for the tests in browser/
window.labels = labels
