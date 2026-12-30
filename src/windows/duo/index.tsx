/**
 * Mini mode's windows, the capsule and the card, and the cards that have a
 * window of their own: query cache, i18n and the transparent widget styles.
 */
import type { Root } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { LanguageRoot } from '@/i18n/LanguageRoot'
import '@/pages/duo/duo.css'
import { EditMenu } from '@/components/ui/edit-menu'
import { queryClient } from '@/lib/query-client'
import type { DeskCard } from '@/lib/tauri-bindings'
import { Capsule } from '@/pages/duo/Capsule'
import { Card } from '@/pages/duo/Card'
import { OwnCard } from '@/pages/duo/OwnCard'
import { WidgetRoot } from '@/pages/duo/WidgetRoot'

/** The cards by the label of their window (`desktop::cards` in Rust). */
const OWN: Record<string, DeskCard> = {
  'card-todo': 'todo',
  'card-month': 'month',
  'card-papers': 'papers',
  'card-gpus': 'gpus',
}

export function renderDuo(root: Root, name: string): void {
  const own = OWN[name]
  root.render(
    <QueryClientProvider client={queryClient}>
      <WidgetRoot>
        <LanguageRoot>
          {own ? (
            <OwnCard card={own} />
          ) : name === 'duo-card' ? (
            <Card />
          ) : (
            <Capsule />
          )}
        </LanguageRoot>
        <EditMenu />
      </WidgetRoot>
    </QueryClientProvider>
  )
}
