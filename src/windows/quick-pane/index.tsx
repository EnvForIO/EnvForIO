/**
 * Quick pane: the small floating window opened by the global shortcut.
 * It is EnvForIO's quick capture: whatever is typed becomes a task in My Day,
 * or an idea when switched with Tab.
 */
import type { Root } from 'react-dom/client'
import { LanguageRoot } from '@/i18n/LanguageRoot'
import QuickPaneApp from '@/components/quick-pane/QuickPaneApp'
import { EditMenu } from '@/components/ui/edit-menu'
import '@/quick-pane.css'

export function renderQuickPane(root: Root): void {
  root.render(
    <LanguageRoot>
      <QuickPaneApp />
      <EditMenu />
    </LanguageRoot>
  )
}
