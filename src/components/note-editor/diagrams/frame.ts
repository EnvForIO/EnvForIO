/**
 * Runs in a frame of its own (`engine.ts`), and draws what it is sent. No
 * more than this and Mermaid is in there.
 */
import type { DiagramTheme, Drawing } from './drawing'
import { drawDiagram } from './mermaid'
import { plainSvg } from './plain-svg'

interface Job {
  id: number
  source: string
  theme: DiagramTheme
  width: number
}

window.addEventListener('message', (event: MessageEvent<Job>) => {
  if (event.source !== window.parent) return
  const { id, source, theme, width } = event.data
  const answer = (drawing: Drawing) =>
    window.parent.postMessage({ id, drawing }, '*')
  // A mistake of the drawer's own is told as one, or the page would wait.
  drawDiagram(source, theme, width)
    .then(drawing =>
      answer('svg' in drawing ? { svg: plainSvg(drawing.svg) } : drawing)
    )
    .catch(() => answer({ problem: { name: 'failed', line: null } }))
})
window.parent.postMessage('ready', '*')
