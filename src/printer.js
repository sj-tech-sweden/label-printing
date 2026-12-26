// The connection to a Brother label printer over WebUSB (Chrome and Edge, on https or localhost).
// One printer at a time.
import { fromUSBDevice } from '@thermal-label/brother-ql-web'
import { describeMedia } from './media.js'
import { LabelPrintError } from './errors.js'

const BROTHER = 0x04f9

let printer = null
let usbDevice = null
let loadedMedia = null
const listeners = new Set()

/** Whether this browser can print over USB. */
export const isSupported = () => typeof navigator !== 'undefined' && !!navigator.usb

export const isConnected = () => !!printer?.connected

/**
 * Opens the browser's list of USB devices and connects to the chosen printer. Must follow a click.
 * When the user closes the list, the browser's `NotFoundError` is thrown.
 * @returns {Promise<Awaited<ReturnType<typeof readStatus>>>}
 */
export async function connect() {
  if (!isConnected()) {
    const device = await navigator.usb.requestDevice({ filters: [{ vendorId: BROTHER }] })
    try {
      printer = await fromUSBDevice(device)
    } catch (error) {
      if (/^Unsupported USB device/.test(error?.message)) {
        throw new LabelPrintError('unsupported-printer', error.message, { model: device.productName })
      }
      throw error
    }
    usbDevice = device
    navigator.usb.addEventListener('disconnect', onUnplugged)
  }
  return readStatus()
}

export async function disconnect() {
  const open = printer
  printer = null
  usbDevice = null
  loadedMedia = null
  if (!open) return
  navigator.usb.removeEventListener('disconnect', onUnplugged)
  await open.close().catch(() => {}) // it may be gone already
}

function onUnplugged(event) {
  if (event.device !== usbDevice) return
  disconnect() // also stops the library from reading from it
  for (const listener of [...listeners]) listener()
}

/**
 * Calls back when the printer is unplugged or switched off.
 * @returns {() => void} Stops it
 */
export function onDisconnect(callback) {
  listeners.add(callback)
  return () => listeners.delete(callback)
}

/**
 * Asks the printer how it is. Null when there is no printer, or when it doesn't answer.
 * @returns {Promise<{ model: string, ready: boolean, mediaLoaded: boolean, media: ReturnType<typeof describeMedia>, errors: { code: string, message: string }[] } | null>}
 */
export async function readStatus() {
  loadedMedia = null
  if (!isConnected()) return null
  try {
    const status = await printer.getStatus()
    loadedMedia = status.detectedMedia ?? null
    return {
      model: printer.model,
      ready: status.ready,
      mediaLoaded: status.mediaLoaded,
      media: describeMedia(loadedMedia),
      errors: status.errors,
    }
  } catch {
    return null
  }
}

/** The printer and its roll, read again because the roll may have been changed. */
export async function openPrinter() {
  if (!isConnected()) throw new LabelPrintError('not-connected', 'No printer is connected')
  const status = await readStatus()
  if (!isConnected()) throw new LabelPrintError('not-connected', 'The printer was disconnected')
  return { device: printer.device, engine: printer.device.engines[0], media: loadedMedia, status }
}

/**
 * Sends labels to the printer, as `encodeLabel` makes them.
 * @param {Uint8Array[]} jobs
 * @param {{ onProgress?: (sent: number, count: number) => void, signal?: AbortSignal }} [options]
 * @returns {Promise<{ count: number, errors: { code: string, message: string }[] }>}
 */
export async function sendJobs(jobs, { onProgress, signal } = {}) {
  const target = printer
  for (const [sent, bytes] of jobs.entries()) {
    if (signal?.aborted) throw new LabelPrintError('stopped', `Stopped after ${sent} of ${jobs.length} labels`, { sent, count: jobs.length })
    if (!target?.connected) throw new LabelPrintError('not-connected', 'The printer was disconnected')
    // `print()` of the library can't leave out the cut or print on the oldest models. These two are
    // private in its types, so its version is locked in package.json.
    await target.serializer.run(() => target.writeChunked(bytes))
    onProgress?.(sent + 1, jobs.length)
  }
  const status = await readStatus()
  return { count: jobs.length, errors: status?.errors ?? [] }
}
