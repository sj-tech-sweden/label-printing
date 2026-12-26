// Which roll to print on, and how a label lies on it.
import { findMediaByDimensions, resolveTapeGeometry } from '@thermal-label/brother-ql-core'

/** What an app needs to know about a roll. `heightMm` is 0 on a continuous one. */
export const describeMedia = (media) =>
  media
    ? { name: media.name, widthMm: media.widthMm, heightMm: media.heightMm ?? 0, continuous: media.type === 'continuous' }
    : null

/** The one-colour continuous roll of this width, or null. */
export const continuousMedia = (widthMm, engine) => findMediaByDimensions(widthMm, 0, false, engine) ?? null

/** The roll for a label of this size, in either direction: a die-cut one, else a continuous one. */
export function mediaForSize(widthMm, heightMm, engine) {
  const [w, h] = [Math.round(widthMm), Math.round(heightMm)]
  return (
    findMediaByDimensions(w, h, false, engine) ??
    findMediaByDimensions(h, w, false, engine) ??
    continuousMedia(w, engine) ??
    continuousMedia(h, engine)
  )
}

/**
 * How a label of `widthMm` × `heightMm` lies on the roll. All sizes are in dots, before the label is
 * turned: the image to make, and the part of it that holds the label. `grow` is the side that lies along a
 * continuous roll, when the design says so.
 */
export function layOut(media, engine, widthMm, heightMm, grow) {
  const dots = (mm) => Math.max(1, Math.round((mm / 25.4) * engine.dpi))
  const across = resolveTapeGeometry(media, engine).printableDots

  let turned
  let length
  let used = across
  if (media.type === 'die-cut') {
    turned = media.widthMm > media.heightMm !== widthMm > heightMm && media.widthMm !== media.heightMm && widthMm !== heightMm
    length = media.dieCutMaskedAreaDots
  } else {
    // The side that is closest to the width of the roll goes across it. A narrower label keeps its size.
    turned = grow ? grow === 'width' : Math.abs(heightMm - media.widthMm) < Math.abs(widthMm - media.widthMm)
    length = dots(turned ? widthMm : heightMm)
    used = Math.min(across, dots(turned ? heightMm : widthMm))
  }
  const start = Math.floor((across - used) / 2)
  return turned
    ? { rotate: 90, width: length, height: across, area: { x: 0, y: start, width: length, height: used } }
    : { rotate: 0, width: across, height: length, area: { x: start, y: 0, width: used, height: length } }
}

/**
 * Where a label that keeps its true size goes on the image of `layOut`: in the middle, so that what the printer
 * can't reach is lost at the edges. Only a label that is larger than the one in the printer is made smaller.
 */
export function trueSize(media, engine, laid, widthMm, heightMm) {
  const dots = engine.dpi / 25.4
  const length = media.type === 'die-cut' ? media.heightMm : laid.rotate ? widthMm : heightMm
  const [across, down] = laid.rotate ? [length, media.widthMm] : [media.widthMm, length]
  const smaller = Math.min(1, across / widthMm, down / heightMm)
  // Rolls are named in whole mm
  const scale = dots * (smaller > 0.97 ? 1 : smaller)
  const [width, height] = [widthMm * scale, heightMm * scale]
  return { x: (laid.width - width) / 2, y: (laid.height - height) / 2, width, height }
}
