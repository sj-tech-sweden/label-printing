/** An image that is different in every corner, with a slope and some grey. */
export function testImage(width, height) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const corner = x < width / 5 && y < height / 3
      const slope = Math.abs(x / width - y / height) < 0.05
      const grey = x > width * 0.7 && y > height * 0.6
      data.set(corner || slope ? [0, 0, 0, 255] : grey ? [150, 150, 150, 255] : [255, 255, 255, 255], (y * width + x) * 4)
    }
  }
  return { data, width, height }
}

/** The bytes that the library's own `print()` sends to a printer. */
export async function bytesFromLibrary(Printer, device, image, media, options) {
  const sent = []
  const transport = { connected: false, write: async (bytes) => sent.push(...bytes), close: async () => {} }
  await new Printer(device, transport).print(image, media, options)
  return Uint8Array.from(sent)
}
