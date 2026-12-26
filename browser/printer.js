// A pretend printer for the browser: it keeps what is sent to it and answers status requests.
// Runs in the page, so it can't use anything outside the function.
export function installPrinter({ productId, widthMm, lengthMm }) {
  const listeners = new Set()
  const waiting = []
  const printer = {
    vendorId: 0x04f9,
    productId,
    productName: 'Pretend printer',
    sent: [],
    configuration: {
      configurationValue: 1,
      interfaces: [
        {
          interfaceNumber: 0,
          alternate: {
            endpoints: [
              { direction: 'out', endpointNumber: 2, packetSize: 64 },
              { direction: 'in', endpointNumber: 1, packetSize: 64 },
            ],
          },
        },
      ],
    },
    open: async () => {},
    claimInterface: async () => {},
    releaseInterface: async () => {},
    close: async () => {},
    transferIn: () => new Promise((resolve) => waiting.push(resolve)),
    async transferOut(_endpoint, data) {
      const bytes = [...data]
      if (bytes.length === 3 && bytes[0] === 0x1b && bytes[1] === 0x69 && bytes[2] === 0x53) {
        if (printer.silent) return
        const status = new Uint8Array(32)
        status[10] = printer.widthMm
        status[11] = printer.widthMm ? (printer.lengthMm ? 0x0b : 0x0a) : 0
        status[17] = printer.lengthMm
        status[9] = printer.error ?? 0
        waiting.shift()?.({ data: new DataView(status.buffer) })
      } else printer.sent.push(...bytes)
    },
    widthMm,
    lengthMm,
  }
  window.pretend = printer
  window.unplug = () => listeners.forEach((listener) => listener({ device: printer }))
  Object.defineProperty(navigator, 'usb', {
    value: {
      requestDevice: async () => printer,
      addEventListener: (_type, listener) => listeners.add(listener),
      removeEventListener: (_type, listener) => listeners.delete(listener),
    },
  })
}

/** The rows of each label in what was sent to an old model (rows are not compressed there). */
export function readRows(sent) {
  const labels = []
  let rows = []
  for (let i = 0; i < sent.length; ) {
    if (sent[i] === 0) i += 1
    else if (sent[i] === 0x1b && sent[i + 1] === 0x40) i += 2
    else if (sent[i] === 0x1b) i += { 0x53: 3, 0x7a: 13, 0x4d: 4, 0x41: 4, 0x4b: 4, 0x64: 5 }[sent[i + 2]]
    else if (sent[i] === 0x67) {
      rows.push(sent.slice(i + 3, i + 3 + sent[i + 2]))
      i += 3 + sent[i + 2]
    } else if (sent[i] === 0x1a) {
      labels.push(rows)
      rows = []
      i += 1
    } else throw new Error(`Unknown byte 0x${sent[i].toString(16)} at ${i}`)
  }
  return labels
}

/** Whether a dot of a printed label is black. The first row that was sent is at the bottom. */
export const isBlack = (rows, x, y) => !!(rows[rows.length - 1 - y][x >> 3] & (0x80 >> (x & 7)))
