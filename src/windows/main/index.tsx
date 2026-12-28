/**
 * Main window: the three-pane app (sidebar, list, details). The start page
 * is chosen before the first render, so no other page flashes by.
 */
import type { Root } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import '@/i18n'
import App from '@/App'
import { EditMenu } from '@/components/ui/edit-menu'
import { queryClient } from '@/lib/query-client'
import { openStartPage } from '@/lib/sidebar-pages'

export async function renderMain(root: Root): Promise<void> {
  await openStartPage()
  root.render(
    <QueryClientProvider client={queryClient}>
      <App />
      <EditMenu />
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  )
}
