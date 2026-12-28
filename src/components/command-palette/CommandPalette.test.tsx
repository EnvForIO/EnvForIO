import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import '@/i18n'
import { initializeCommandSystem } from '@/lib/commands'
import type { Project } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { CommandPalette } from './CommandPalette'

vi.mock('@/api/projects', () => {
  const data = [
    { id: 3, name: 'Thesis: chapter 2', isArchived: false },
    { id: 4, name: 'Old thesis', isArchived: true },
    { id: 5, name: 'Overview talk', isArchived: false },
  ] as Project[]
  return { useProjects: () => ({ data }) }
})
Element.prototype.scrollIntoView = vi.fn() // not in jsdom, used by cmdk

beforeEach(() => {
  initializeCommandSystem()
  useUIStore.getState().selectView('MyDay')
  useUIStore.getState().setCommandPaletteOpen(false)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CommandPalette />
    </QueryClientProvider>
  )
})

const search = async (text: string) => {
  const user = userEvent.setup()
  await user.keyboard('{Control>}k{/Control}')
  await user.type(await screen.findByRole('combobox'), text)
  return user
}

it('opens a page by name', async () => {
  const user = await search('monitor')
  await user.keyboard('{Enter}')
  expect(useUIStore.getState()).toMatchObject({
    page: 'monitor',
    commandPaletteOpen: false,
  })
})

it('finds every Research tab under "research"', async () => {
  await search('research')
  expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual([
    'ResearchOverview',
    'IdeasResearch',
    'LibraryResearch',
  ])
})

it('opens an open project by its name, and leaves archived ones out', async () => {
  const user = await search('thesis')
  expect(screen.getAllByRole('option')).toHaveLength(1)
  expect(screen.getByText('Thesis: chapter 2')).toBeInTheDocument()
  await user.keyboard('{Enter}')
  expect(useUIStore.getState().selectedProjectId).toBe(3)
})

const found = () => screen.getAllByRole('option').map(o => o.textContent)

it('matches every word, in any order', async () => {
  await search('research  library')
  expect(found()).toEqual(['LibraryResearch'])
})

it('puts the best match first, whatever its group', async () => {
  // A project's name beats a page that only mentions the word beside its name.
  await search('overview')
  expect(found()).toEqual(['Overview talkProject', 'ResearchOverview'])
})
