/**
 * Main window: the three-pane app (sidebar, list, details). The first render
 * waits for nothing and is already on the start page. Whatever fails while
 * rendering, hooks of App included, ends in the ErrorBoundary's message.
 */
import type { Root } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import '@/i18n'
import App from '@/App'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { EditMenu } from '@/components/ui/edit-menu'
import { Tips } from '@/components/ui/tips'
import { queryClient } from '@/lib/query-client'
import { openStartPage } from '@/lib/sidebar-pages'

export function renderMain(root: Root): void {
  openStartPage()
  root.render(
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
        <EditMenu />
        <Tips />
        <ReactQueryDevtools initialIsOpen={false} />
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
