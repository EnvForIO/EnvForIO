/** What is open of the templates: the menu, or the dialog for one. */
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'

interface TemplateState {
  isMenuOpen: boolean
  /** The path of the template a note is being made from. */
  asked: string | null
  setMenuOpen: (open: boolean) => void
  ask: (template: string | null) => void
}

export const useTemplateStore = create<TemplateState>()(
  devtools(
    set => ({
      isMenuOpen: false,
      asked: null,
      setMenuOpen: isMenuOpen => set({ isMenuOpen }, undefined, 'setMenuOpen'),
      ask: asked => set({ asked }, undefined, 'ask'),
    }),
    { name: 'template-store' }
  )
)
