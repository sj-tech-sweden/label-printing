// Looks for problems before something is printed.
import { unprintableMm } from './design.js'
import { checkLabels, labelPages } from './layout.js'

/**
 * What the user should know before a design is printed for many items, as `checkLabels` gives it, with `items`: the
 * places in the list of those that it is about.
 * @param {{ x: number, y: number }} [margin] What the printer leaves white. Without it, that of a label printer.
 * @returns {{ id: string, code: string, value?: string, items: number[] }[]}
 */
export function checkItems(design, items, content, margin = unprintableMm(design)) {
  const found = new Map()
  items.forEach((item, index) => {
    for (const problem of checkLabels(labelPages(design, item, content), margin)) {
      const key = `${problem.id} ${problem.code}`
      if (!found.has(key)) found.set(key, { ...problem, items: [] })
      found.get(key).items.push(index)
    }
  })
  return [...found.values()]
}
