/**
 * Mermaid writes its colours as CSS variables and reckons some of them out
 * while the drawing is shown. Word, Inkscape and older web views know neither
 * and would paint it black. So, in the frame, each element gets what the
 * browser made of them as plain attributes.
 */

/** Handed down from an element to those in it. */
const INHERITED = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'letter-spacing',
  'paint-order',
  'visibility',
]
/** Its own only, with what it is when nobody says anything. */
const OWN: Record<string, string> = {
  opacity: '1',
  display: 'inline',
  'dominant-baseline': 'auto',
  'text-decoration-line': 'none',
  'stop-color': 'rgb(0, 0, 0)',
  'stop-opacity': '1',
}
const SHAPE = ['rx', 'ry', 'r'] // may come from a variable too

let pen: CanvasRenderingContext2D | null | undefined

/** `color(srgb …)` as `#rrggbb`; what is no colour stays as it is. */
function plainColor(value: string): string {
  if (!/^(?:rgb|color|hsl|ok|lab|lch)/.test(value)) return value
  pen ??= document
    .createElement('canvas')
    .getContext('2d', { willReadFrequently: true })
  if (!pen) return value
  pen.clearRect(0, 0, 1, 1)
  pen.fillStyle = value
  pen.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0, a = 0] = pen.getImageData(0, 0, 1, 1).data
  const hex = [r, g, b].map(part => part.toString(16).padStart(2, '0')).join('')
  if (a === 0) return 'none'
  return a === 255
    ? `#${hex}`
    : `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`
}

const isColor = (name: string) => /^(?:fill|stroke|stop-color)$/.test(name)

function said(element: Element): Map<string, string> {
  const style = getComputedStyle(element)
  const found = new Map<string, string>()
  for (const name of INHERITED) found.set(name, style.getPropertyValue(name))
  for (const [name, usual] of Object.entries(OWN)) {
    const value = style.getPropertyValue(name)
    if (value !== usual) found.set(name, value)
  }
  if (/^(?:rect|circle|ellipse)$/.test(element.localName))
    for (const name of SHAPE) {
      const value = style.getPropertyValue(name)
      if (/^[\d.]+px$/.test(value)) found.set(name, value.slice(0, -2))
    }
  return found
}

/** `svg` with nothing left to reckon out. */
export function plainSvg(svg: string): string {
  const box = document.createElement('div')
  box.innerHTML = svg
  document.body.append(box)
  const root = box.querySelector('svg')
  if (!root) return svg
  // First all is read, then written, or the one would change the other.
  const elements = [root, ...root.querySelectorAll('*')].filter(
    element => !/^(?:style|title|desc)$/.test(element.localName)
  )
  const looks = new Map(elements.map(element => [element, said(element)]))
  for (const [element, look] of looks) {
    const above = element.parentElement && looks.get(element.parentElement)
    element.removeAttribute('style')
    element.removeAttribute('class')
    for (const [name, value] of look) {
      const isSame = name in OWN ? false : above?.get(name) === value
      const attribute = name.replace('-line', '')
      if (isSame) element.removeAttribute(attribute)
      else
        element.setAttribute(
          attribute,
          isColor(name) ? plainColor(value) : value
        )
    }
  }
  for (const style of root.querySelectorAll('style')) style.remove()
  const plain = new XMLSerializer().serializeToString(root)
  box.remove()
  return plain
}
