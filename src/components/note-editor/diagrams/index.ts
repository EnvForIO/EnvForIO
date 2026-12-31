/**
 * Diagrams from ```mermaid blocks. `preview/blocks.ts` puts the widgets in;
 * nothing here is loaded to draw before a note has such a block.
 *
 * - `drawing.ts`  the interface; `mermaid.ts` draws, in the colours of
 *   `mermaid-theme.ts`; `frame.ts` around it
 * - `engine.ts`   the frame, one drawing at a time, the time limit
 * - `safe-svg.ts` our own check; `pictures.ts` keeps what was drawn
 * - `show.ts`     a drawing in its box; `widget.ts` in the note
 * - `tools.ts`, `copy.ts`, `large.ts` what can be done with it
 * - `print.ts`    for paper, in the export as LaTeX
 */
import type { Extension } from '@codemirror/state'
import { drawnAhead } from './ahead'
import { roomForDrawing } from './widget'
import { wrongLine } from './wrong-line'
import './diagrams.css'

export { diagramOf, DiagramPreview, DiagramWidget } from './widget'

export const diagrams: Extension = [wrongLine, drawnAhead, roomForDrawing]
