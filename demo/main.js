import * as labels from '../src/index.js'

const byId = (id) => document.getElementById(id)
const log = (value) => (byId('log').textContent = typeof value === 'string' ? value : JSON.stringify(value, null, 2))

const items = [
  { name: 'Moving head 1', code: 'MH-0001' },
  { name: 'Moving head 2', code: 'MH-0002' },
]
const logo = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><path d="M0 40L40 0l40 40z"/></svg>')}`
const content = { value: (element, item) => item[element.source], logo: () => logo }

for (const { key } of Object.values(labels.PRESETS)) byId('size').add(new Option(key))
byId('size').add(new Option('29x90'))
const preset = () => labels.getPreset(byId('size').value)

function design() {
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
byId('size').onchange = preview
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
