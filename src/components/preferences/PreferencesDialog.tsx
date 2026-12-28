/** Preferences: its panes at the left, the chosen one beside them. */
import { useTranslation } from 'react-i18next'
import {
  ArchiveRestore,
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
import { useUIStore, type PreferencePane } from '@/store/ui-store'
import { GeneralPane } from './panes/GeneralPane'
import { AppearancePane } from './panes/AppearancePane'
import { BackupsPane } from './panes/BackupsPane'
import { PlanningPane } from './panes/PlanningPane'

const PANES: { id: PreferencePane; icon: LucideIcon }[] = [
  { id: 'general', icon: Settings },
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

  return (
    <Dialog open={preferencesOpen} onOpenChange={setPreferencesOpen}>
      <DialogContent className="flex h-[min(38rem,calc(100vh-4rem))] gap-0 overflow-hidden p-0 sm:max-w-[min(56rem,calc(100%-4rem))]">
        <DialogDescription className="sr-only">
          {t('preferences.description')}
        </DialogDescription>
        <nav className="nav-group w-52 shrink-0 bg-frame p-3">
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
          <DialogTitle className="px-7 pt-6 pb-4 font-title text-xl leading-tight">
            {t(`preferences.${activePane}`)}
          </DialogTitle>
          <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-7">
            {activePane === 'general' && <GeneralPane />}
            {activePane === 'planning' && <PlanningPane />}
            {activePane === 'appearance' && <AppearancePane />}
            {activePane === 'backups' && <BackupsPane />}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
