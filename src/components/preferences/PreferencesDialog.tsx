/** Preferences: its panes at the left, the chosen one beside them. */
import { useLayoutEffect } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArchiveRestore,
  Keyboard,
  Settings,
  Palette,
  CalendarClock,
  type LucideIcon,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { navItemClass } from '@/components/layout/nav-item'
import { putSheetAside } from '@/lib/own-css/sheet'
import { useUIStore, type PreferencePane } from '@/store/ui-store'
import { GeneralPane } from './panes/GeneralPane'
import { AppearancePane } from './panes/AppearancePane'
import { BackupsPane } from './panes/BackupsPane'
import { PlanningPane } from './panes/PlanningPane'
import { ShortcutsPane } from './panes/ShortcutsPane'

const PANES: { id: PreferencePane; icon: LucideIcon }[] = [
  { id: 'general', icon: Settings },
  { id: 'shortcuts', icon: Keyboard },
  { id: 'planning', icon: CalendarClock },
  { id: 'appearance', icon: Palette },
  { id: 'backups', icon: ArchiveRestore },
]

export function PreferencesDialog() {
  const { t } = useTranslation()
  // In the store, so "Set daily time" elsewhere can open the Planning pane.
  const activePane = useUIStore(state => state.preferencesPane)
  const setActivePane = useUIStore(state => state.setPreferencesPane)
  const preferencesOpen = useUIStore(state => state.preferencesOpen)
  const setPreferencesOpen = useUIStore(state => state.setPreferencesOpen)

  // The user's own CSS is turned off here, so it must not reach this.
  useLayoutEffect(() => {
    putSheetAside(preferencesOpen)
    return () => putSheetAside(false)
  }, [preferencesOpen])

  return (
    <Dialog open={preferencesOpen} onOpenChange={setPreferencesOpen}>
      <DialogContent className="flex h-[min(38rem,calc(100vh-4rem))] gap-0 overflow-hidden p-0 sm:max-w-[min(50rem,calc(100%-4rem))]">
        <DialogDescription className="sr-only">
          {t('preferences.description')}
        </DialogDescription>
        <nav className="nav-group w-max max-w-64 min-w-48 shrink-0 bg-frame p-2">
          <p className="nav-heading">{t('preferences.title')}</p>
          {PANES.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={activePane === id}
              onClick={() => setActivePane(id)}
              className={navItemClass(activePane === id)}
            >
              <Icon className="nav-icon" />
              <span className="nav-label">{t(`preferences.${id}`)}</span>
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <DialogTitle className="type-page px-6 pt-5 pb-3">
            {t(`preferences.${activePane}`)}
          </DialogTitle>
          {/* relative: the hidden radio buttons scroll with it. */}
          <div className="relative min-h-0 flex-1 overflow-y-auto ps-6 pe-[0.875rem] pb-6 [scrollbar-gutter:stable]">
            {activePane === 'general' && <GeneralPane />}
            {activePane === 'shortcuts' && <ShortcutsPane />}
            {activePane === 'planning' && <PlanningPane />}
            {activePane === 'appearance' && <AppearancePane />}
            {activePane === 'backups' && <BackupsPane />}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
