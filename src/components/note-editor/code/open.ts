/**
 * Which code block a picture is made of, from the button on it or the
 * right-click menu to the dialog. The code is taken when it is asked for: what
 * happens to the note meanwhile does not matter to the picture.
 */
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { create } from 'zustand'
import { type Code, colouredCode } from './coloured'

interface Asked {
  view: EditorView // the note it is in: its dialog shows it
  code: Code
}

export const useCodePicture = create<{ asked: Asked | null }>(() => ({
  asked: null,
}))

/** `state` and `pos`: the block as it was when it was pointed at. */
export function askPicture(view: EditorView, state: EditorState, pos: number) {
  const code = colouredCode(state, pos)
  if (code) useCodePicture.setState({ asked: { view, code } })
}

export const closePicture = () => useCodePicture.setState({ asked: null })
