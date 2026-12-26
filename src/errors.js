/** An error with a `code` that the app can translate. `message` is for logs. */
export class LabelPrintError extends Error {
  /**
   * @param {'unsupported-printer'|'not-connected'|'unknown-media'|'wrong-media'|'bad-barcode'|'bad-image'|'popup-blocked'} code
   */
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'LabelPrintError'
    this.code = code
    this.details = details
  }
}
