/** What the field shows, and when it is asked for by key. */
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { Watched } from '../watched'
import { type Finding, finding } from './state'

export interface Asked {
  finding: Finding
  /** One more each time the field is asked to take the focus. */
  times: number
  replaces: boolean
}

class FindWatch {
  readonly shown: Watched<Asked>

  constructor(view: EditorView) {
    const value = view.state.field(finding)
    this.shown = new Watched({ finding: value, times: 0, replaces: false })
  }

  update({ state, startState }: ViewUpdate): void {
    const value = state.field(finding)
    if (value !== startState.field(finding))
      this.shown.set({ ...this.shown.get(), finding: value })
  }
}

export const findWatch = ViewPlugin.fromClass(FindWatch)

export const shownFinding = (view: EditorView): Watched<Asked> | undefined =>
  view.plugin(findWatch)?.shown

export function ask(view: EditorView, replaces: boolean): void {
  const shown = shownFinding(view)
  const now = shown?.get()
  if (shown && now)
    shown.set({
      ...now,
      times: now.times + 1,
      replaces: replaces || (now.finding.isOpen && now.replaces),
    })
}

export function setReplaces(view: EditorView, replaces: boolean): void {
  const shown = shownFinding(view)
  shown?.set({ ...shown.get(), replaces })
}
