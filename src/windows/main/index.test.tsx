import { act, screen } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import { renderMain } from '.'

const app = vi.hoisted(() => ({ broken: false }))
vi.mock('@/App', async () => {
  const { useUIStore } = await import('@/store/ui-store')
  return {
    default: function App() {
      const page = useUIStore(state => state.page)
      if (app.broken) throw new Error('a hook failed')
      return <p>Page: {page}</p>
    },
  }
})

const container = document.createElement('div')
beforeEach(() => {
  document.body.append(container)
  localStorage.setItem('ui-start-page', 'monitor')
})
afterEach(() => vi.restoreAllMocks())

it('renders on the start page at once, though Rust never answers', async () => {
  vi.mocked(commands.loadPreferences).mockReturnValue(
    new Promise(() => undefined)
  )
  const root = createRoot(container)
  act(() => renderMain(root))
  expect(screen.getByText('Page: monitor')).toBeInTheDocument()
  act(() => root.unmount())
})

it('says so when the app itself fails, instead of an empty window', () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  app.broken = true
  const root = createRoot(container)
  act(() => renderMain(root))
  expect(screen.getByText('Something went wrong')).toBeInTheDocument()
  act(() => root.unmount())
})
