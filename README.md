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

A design is measured in mm and holds elements. The app saves it as it is, and decides what each field shows.

```js
import { createDesign, printDesign, printOnPaper } from '@sj-tech-sweden/label-printing'

const design = createDesign({
  widthMm: 62,
  heightMm: 29,
  elements: [
    { kind: 'text', text: '{name}', x: 3, y: 4, w: 36, h: 6, size: 4, bold: true },
    { kind: 'text', text: '{tag} · {place}', x: 3, y: 10, w: 36, h: 4, size: 3 },
    { kind: 'qrcode', text: '{url}', x: 41, y: 5, w: 18, h: 18 },
  ],
})
const job = {
  design,
  items: devices, // one label for each
  content: {
    value: (element, device) => device[element.source], // the value of a field
    logo: (element) => logoUrl(element.source),
    items: (element, device) => device[element.source], // what a part is repeated for
  },
}
await printDesign({ ...job, cut: true }) // on the connected Brother printer
await printOnPaper({ ...job, title: 'Labels' }) // on any printer. `sheet` puts many on a page
```

Both take `copies`, how many of each label. `printDesign` also takes `onProgress(sent, count)`, and an `AbortSignal` as `signal`
that stops before the next label. `printOnPaper` takes `skip`, how many labels are gone already on the first sheet.

`createDesign()` and `createElement()` fill in what is missing. Every element has `id`, `kind`, `x`, `y`, `w`, `h` and
`rotate` (0, 90, 180 or 270), and:

| Kind | What it has |
| --- | --- |
| `text` | `text`, where `{key}` is a field. `size` in mm, `bold`, `align`, `valign`, `fit` (shrink a long text), `lines` (the most it may have), `invert` (white on black). A line break in the text begins a line, which is left out when its fields have no value |
| `barcode` (CODE128), `qrcode` | `text`, as above |
| `logo` | `source` |
| `picture` | `src`, the picture itself as `data:image/…`, so it needs no server. It is made black and white, or with `photo` its shades are printed as small dots |
| `line` | A black area: a thin one is a line |
| `box` | A frame that is `stroke` mm thick, or black with `fill`. `radius` makes its corners round. On a label that grows, a box that goes to its end grows with it |
| `repeat` | `elements`, once for each item that `content.items` gives. The next one goes `w` mm to the right, or `h` mm down with `direction: 'down'`. `line` draws lines around them. What it is repeated for is in `source`, and `onlyUsed` is for the app |

- A field without a value takes the separator beside it along: `{tag} · {place}` without a place is only the tag.
- In a repeated part, `content.value` gets the repeated item, and the item of the label as a third argument.
- `grow: 'width'` or `'height'` makes that side as long as it needs to be, on a continuous roll. Its size in the design is the
  shortest it gets. What comes after a repeated part moves along.
- What doesn't fit on a label, or on 1 metre, goes on the next one, with everything around the repeated part.
- On a label printer a design keeps its true size, and one that is larger than the label in the printer is not printed. `unprintableMm(design)` is how much the printer leaves white at the edges.

To start from something, and for labels of another size:

| Function | What it does |
| --- | --- |
| `readyDesigns({ title, code, link, details, more, owner, contact, logo })` | Fifteen designs as `{ key, design }`: `standard`, `qr`, `barcode`, `text`, `owner`, `large`, `largeBarcode`, `sign`, `upright`, `banner`, `framed`, `small`, `long`, `strip` and `flag` (around a cable). Each has a QR code or a barcode, or only text. The app gives the texts, such as `title: '{name}'` and `code: '{tag}'`, and a name for each key |
| `fitDesign(design, { widthMm, heightMm, grow }, lengthMm)` | The design on a label of another size. It is scaled, or its parts are placed anew when the shape is very different. `lengthMm` is how long a design that grows is now |

For an editor or a preview:

| Function | What it does |
| --- | --- |
| `labelPages(design, item, content)` | The labels of one item: `{ widthMm, heightMm, parts }` |
| `pageSvg(page, { width, height, skipBad, asPrinted })` | One of them as an SVG image, the same as it is printed. With `asPrinted`, pictures have no colours, as on a label printer |
| `checkLabels(pages, margin)` | What to look out for: `{ id, code, value }` with the code `bad-barcode`, `bad-qrcode`, `small-code`, `close-code` (something is on top of it), `no-value` (it is left out), `hidden` (black on black), `text-cut` or `outside` |
| `checkItems(design, items, content, margin)` | The same for many items, before they are printed. `items` says which ones each problem is about |
| `fieldsIn(text)` | The keys of the fields in a text |
| `labelRolls()` | The rolls of the Brother QL printers |
| `barcodeSvg(value, width, height)`, `qrSvg(value, size)` | The codes alone. Leave some empty space around a QR code |

`PRESETS` and `getPreset(key)` are sizes to choose from. Those with `mode: 'grid'` are A4 sheets of labels, for `sheet`. A key such as `38x90` is a size in mm.
`printCalibration({ widthMm, heightMm })` prints a frame with the name of each side.
`printDesign` uses the roll that the printer says it has. If it doesn't say, the size of the design decides.

### Older designs

A design without `version` has its elements on a `canvas`: `{ elements, canvas, widthMm, heightMm }`. An element is
`{ id, kind, source, text, x, y, w, h, fontSize }`, where `kind` is `field`, `text`, `barcode`, `qrcode` or `logo`. It is
printed as before. `isInMm(design)` tells the two apart, and `convertDesign(design)` makes one in mm that looks the same.
`designSize(canvas, preset)` gives the size in mm of a design that was saved with a canvas and a preset, and
`normalizeElement()` fills in what an element lacks.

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
| `wrong-media` | `printImages`, or a design that grows, needs another roll than the one in the printer |
| `bad-barcode` | A value has a character that a barcode can't hold, such as å (`details.value`). `barcodeSvg` throws it too |
| `bad-qrcode` | A value is too long for a QR code (`details.value`). `qrSvg` throws it too |
| `too-large` | A design in mm is larger than the label in the printer (`details.loaded`) |
| `stopped` | The `signal` stopped it, after `details.sent` labels |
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
