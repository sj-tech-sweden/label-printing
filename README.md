# Label printing

Label printing for [Stockwire Rental](https://github.com/sj-tech-sweden/stockwire-rental) and
[Stagewire](https://github.com/sj-tech-sweden/stagewire):

- straight to a **Brother label printer** over USB, without a driver, in Chrome and Edge
- on **any other printer**, through the print window of the browser

```bash
npm install @sj-tech-sweden/label-printing
```

It has no user interface and no texts. The app has the buttons, the translations and the data.

## The printer

```js
import { connect, disconnect, isConnected, isSupported, onDisconnect, readStatus } from '@sj-tech-sweden/label-printing'
```

| Function | What it does |
| --- | --- |
| `isSupported()` | Whether this browser can print over USB |
| `connect()` | Opens the browser's list of USB devices and connects. Must follow a click. Gives the status |
| `readStatus()` | `{ model, ready, mediaLoaded, media, errors }`, or `null` when the printer doesn't answer. `media` is `{ name, widthMm, heightMm, continuous }` |
| `isConnected()`, `disconnect()` | |
| `onDisconnect(callback)` | Calls back when the printer is unplugged or switched off. Gives a function that stops it |

WebUSB needs https or localhost, and a `Permissions-Policy` header that doesn't turn off `usb`.

## Print a design

A design has elements on a canvas, and a size in mm. The app decides what each element shows.

```js
import { printDesign, printOnPaper } from '@sj-tech-sweden/label-printing'

const job = {
  design: { elements, canvas: { width: 620, height: 290 }, widthMm: 62, heightMm: 29 },
  items: devices, // one label for each
  content: {
    value: (element, device) => device[element.source],
    logo: (element) => logoUrl(element.source),
  },
}
await printDesign({ ...job, cut: true }) // on the connected Brother printer
await printOnPaper({ ...job, title: 'Labels' }) // on any printer. `sheet` puts many on a page
```

An element is `{ id, kind, source, text, x, y, w, h, fontSize }`, where `kind` is `field`, `text`, `barcode`
(CODE128), `qrcode` or `logo`. `normalizeElement()` fills in what is missing.

- `PRESETS` and `getPreset(key)` are sizes to choose from. A key such as `38x90` is a size in mm.
- `designSize(canvas, preset)` gives the size in mm of a design that was saved with a canvas and a preset.
- `barcodeSvg(value, width, height)` and `qrSvg(value, size)` show the same codes in an editor. A barcode has the empty
  space that a scanner needs at its sides. Leave some around a QR code.
- `printCalibration({ widthMm, heightMm })` prints a frame with the name of each side.

`printDesign` uses the roll that the printer says it has. If it doesn't say, the size of the design decides.

## Print ready images

For labels that are drawn on a server, on a continuous roll. They are printed dot for dot, at 300 dpi on a QL printer.

```js
await printImages(labels.map((label) => `data:image/png;base64,${label.png}`), { widthMm: 62 })
```

## When something goes wrong

Printing on a Brother printer gives `{ count, errors }`, where `errors` is what the printer says afterwards, such as
`cover_open`. What can't be printed throws a `LabelPrintError` with a `code` to translate:

| Code | Why |
| --- | --- |
| `unsupported-printer` | The chosen device is not a label printer that is known here |
| `not-connected` | There is no printer, or it was unplugged |
| `unknown-media` | No roll is known for this size |
| `wrong-media` | `printImages` needs another roll than the one in the printer |
| `bad-barcode` | A value has a character that a barcode can't hold, such as å (`details.value`). `barcodeSvg` throws it too |
| `bad-image` | An image for `printImages` can't be read |
| `popup-blocked` | The browser blocked the print window |

`connect()` throws the browser's own `NotFoundError` when the user closes the list.

## Printers

[@thermal-label/brother-ql](https://github.com/thermal-label/brother-ql) talks to the printer and knows the models and rolls.

| Models | State |
| --- | --- |
| QL-500, 550, 560, 570, 700 | They need other bytes than the library makes, see `src/encode.js`. The tests compare with the bytes that the apps sent before |
| Other QL | The bytes of the library, which its author has tried on QL-720NW, QL-800 and QL-820NWB |
| P-touch PT-E550W, P750W, P900, P900W, P910BT, P950NW | The bytes of the library. Nobody has tried them |

An app that starts to use this package must remove its own patches of `@thermal-label/brother-ql-core` and `-web`.

## Work on it

`npm ci`, then `npm run demo` opens a page to try a printer from. `npm run check` runs the tests, and
`npm run check:browser` prints on a pretend printer in Chromium (first time: `npx playwright install chromium`).

## Release

release-please keeps a release pull request open. Merging it creates the release and publishes the package to npm.

Publishing uses [npm trusted publishing](https://docs.npmjs.com/trusted-publishers), so there is no npm token to store.
It is set up once, after a first version has been published by hand: on npmjs.com, open the package settings and add
`sj-tech-sweden/label-printing` with the workflow `release.yml`.
