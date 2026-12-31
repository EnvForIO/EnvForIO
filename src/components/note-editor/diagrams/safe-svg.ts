/**
 * Our own check of a drawing, whoever made it: only shapes, words and colours
 * pass. No scripts, no pages within, nothing loaded, no links. It is then
 * shown as an <img>, where the browser runs and loads nothing either; this
 * check is also for those who copy the SVG and open it elsewhere.
 */
const ELEMENTS = new Set(
  (
    'svg g defs symbol use title desc path rect circle ellipse line polyline ' +
    'polygon text tspan textPath marker clipPath mask pattern linearGradient ' +
    'radialGradient stop style filter feBlend feColorMatrix feComposite ' +
    'feDropShadow feFlood feGaussianBlur feMerge feMergeNode feOffset'
  ).split(' ')
)
const LONGEST = 3_000_000 // characters
const FAR = 100_000 // px, wider or higher is no drawing

/** A style that could load something. A backslash may hide any of these. */
const LOADS = /url\((?!\s*["']?#)|@import|image-set|@font-face|src\s*\(|\\/i

const isSafeAttribute = ({ name, localName, value }: Attr): boolean =>
  !/^on/i.test(localName) &&
  name !== 'xml:base' &&
  !(localName === 'href' && !value.trim().startsWith('#')) &&
  localName !== 'src' &&
  !LOADS.test(value)

/** What a link holds, at its place, but leading nowhere. */
function groupOf(link: Element): Element {
  const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  for (const name of ['class', 'transform', 'style']) {
    const value = link.getAttribute(name)
    if (value !== null) group.setAttribute(name, value)
  }
  group.append(...link.childNodes)
  return group
}

function clean(element: Element): void {
  for (const attribute of [...element.attributes])
    if (!isSafeAttribute(attribute)) element.removeAttributeNode(attribute)
  for (const child of [...element.childNodes]) {
    if (child instanceof Element) {
      clean(child)
      if (child.localName === 'a') child.replaceWith(groupOf(child))
      else if (!ELEMENTS.has(child.localName)) child.remove()
      else if (child.localName === 'style' && LOADS.test(child.textContent))
        child.remove()
    } else if (child.nodeType !== Node.TEXT_NODE) child.remove()
  }
}

export interface Picture {
  svg: string
  width: number // px, as it was drawn
  height: number
  label: string // what is in it, for those who do not see it
}

/** Its own size: that of the view box, as Mermaid writes "100%" for a width. */
function sizeOf(svg: Element): { width: number; height: number } | null {
  const box = svg
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number)
  const width = box?.[2] ?? parseFloat(svg.getAttribute('width') ?? '')
  const height = box?.[3] ?? parseFloat(svg.getAttribute('height') ?? '')
  const isSize = (n: number) => n > 0 && n < FAR
  return isSize(width) && isSize(height) ? { width, height } : null
}

export function safePicture(source: string): Picture | null {
  if (source.length > LONGEST) return null
  // As HTML, not as XML: Mermaid writes links whose prefix it never declares,
  // and HTML knows no entities of its own, which can make a small file huge.
  const page = new DOMParser().parseFromString(source, 'text/html')
  const svg = page.querySelector('body > svg')
  if (!svg) return null
  const size = sizeOf(svg)
  if (!size) return null
  clean(svg)
  svg.removeAttribute('style') // Mermaid's max-width
  svg.setAttribute('width', String(size.width))
  svg.setAttribute('height', String(size.height))
  const label =
    svg.getAttribute('aria-label') ??
    [...svg.querySelectorAll(':scope > title, :scope > desc')]
      .map(({ textContent }) => textContent)
      .join('. ')
  return { ...size, label, svg: new XMLSerializer().serializeToString(svg) }
}
