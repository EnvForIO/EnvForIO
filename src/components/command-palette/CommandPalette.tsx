/**
 * The command palette (Ctrl+K): type to find a page, a project, a paper, an
 * idea, a task, a run, a note or an action by its name, and below them the sentences
 * with the words typed. Enter opens or runs it. The commands are in
 * `lib/commands`, the things in `use-things.ts`, the sentences in
 * `use-sentences.ts`.
 */
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { useUIStore } from '@/store/ui-store'
import { PaletteContent } from './PaletteContent'
import { useChangingCommands } from './use-changing-commands'

export function CommandPalette() {
  const { t } = useTranslation()
  const commandPaletteOpen = useUIStore(state => state.commandPaletteOpen)
  const setCommandPaletteOpen = useUIStore(state => state.setCommandPaletteOpen)
  const toggleCommandPalette = useUIStore(state => state.toggleCommandPalette)
  useChangingCommands()

  // Keyboard shortcut handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        toggleCommandPalette()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [toggleCommandPalette])

  return (
    <Dialog open={commandPaletteOpen} onOpenChange={setCommandPaletteOpen}>
      {/* By its top edge: it must not jump while the results change. */}
      <DialogContent
        showCloseButton={false}
        className="glass top-[8vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-[min(66rem,calc(100%-2rem))]"
      >
        <DialogTitle className="sr-only">
          {t('commandPalette.title')}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {t('commandPalette.placeholder')}
        </DialogDescription>
        <PaletteContent />
      </DialogContent>
    </Dialog>
  )
}
