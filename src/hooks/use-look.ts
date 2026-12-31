/**
 * The palettes and the text of notes, and changing them: at once on the page,
 * and kept in Preferences when the hands rest, as a step of a size is one of
 * several.
 */
import { useQueryClient } from '@tanstack/react-query'
import { NORMAL, rememberNoteText, SIZES } from '@/lib/note-text'
import { palettesOf, rememberPalettes, type Side } from '@/lib/palette'
import type { AppPreferences, NoteText, Palette } from '@/lib/tauri-bindings'
import {
  preferencesQueryKeys,
  usePreferences,
  useSavePreferences,
} from '@/services/preferences'

const REST = 250 // ms

let resting: ReturnType<typeof setTimeout> | undefined

export function useLook() {
  const queryClient = useQueryClient()
  const { data } = usePreferences()
  const { mutate: save } = useSavePreferences()
  const key = preferencesQueryKeys.preferences()
  const known = () => queryClient.getQueryData<AppPreferences>(key)

  const change = (what: Partial<AppPreferences>) => {
    const now = known()
    if (!now) return
    queryClient.setQueryData(key, { ...now, ...what })
    clearTimeout(resting)
    resting = setTimeout(() => {
      const last = known()
      if (last) save(last)
    }, REST)
  }

  return {
    palettes: palettesOf(data),
    noteText: { ...NORMAL, ...data?.note_text },
    choosePalette: (side: Side, palette: Palette) => {
      const next = { ...palettesOf(known()), [side]: palette }
      rememberPalettes(next)
      change({ palette: next.light, dark_palette: next.dark })
    },
    changeNoteText: (what: Partial<NoteText>) => {
      const look = { ...NORMAL, ...known()?.note_text, ...what }
      rememberNoteText(look)
      change({ note_text: look })
    },
    /** From the size there is now, which may not be drawn yet. */
    stepNoteSize: (by: 1 | -1) => {
      const now = { ...NORMAL, ...known()?.note_text }
      const size = Math.min(SIZES.most, Math.max(SIZES.least, now.size + by))
      const look = { ...now, size }
      rememberNoteText(look)
      change({ note_text: look })
    },
  }
}
