/**
 * Draws all diagrams of a note soon after it is opened, one by one while
 * nothing else goes on, so that each is there, at its full height, when the
 * reader comes to it.
 */
import { syntaxTree } from '@codemirror/language'
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { pictureOf } from './pictures'
import { onRoom, roomIn } from './room'
import { diagramsIn } from './widget'

const AFTER = 600 // ms without a change

export const drawnAhead = ViewPlugin.fromClass(
  class {
    private timer: ReturnType<typeof setTimeout> | undefined
    private turn = 0

    private readonly unwatch: () => void

    constructor(readonly view: EditorView) {
      this.plan()
      this.unwatch = onRoom(view, () => this.plan())
    }

    update({ docChanged, state, startState }: ViewUpdate): void {
      if (docChanged || syntaxTree(state) !== syntaxTree(startState))
        this.plan()
    }

    private plan(): void {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => void this.run(), AFTER)
    }

    private async run(): Promise<void> {
      const turn = ++this.turn
      for (const source of diagramsIn(this.view.state)) {
        if (turn !== this.turn) return
        await pictureOf(source, roomIn(this.view), false)
      }
    }

    destroy(): void {
      this.unwatch()
      this.turn++
      clearTimeout(this.timer)
    }
  }
)
