import { beforeEach, expect, it, vi } from 'vitest'
import { commands, type Submission } from '@/lib/tauri-bindings'
import { paper } from '@/pages/submissions/list/made-up'
import { fireEvent, render, screen, within } from '@/test/test-utils'
import { CardPapers } from './CardPapers'
import { useCardPapers } from './papers-store'

const openSubmission = vi.fn().mockResolvedValue(null)
const show = (papers: Submission[]) => {
  Object.assign(commands, {
    openSubmission,
    listSubmissions: () => Promise.resolve({ status: 'ok', data: papers }),
  })
  return render(<CardPapers today="2026-11-29" />)
}
const seven = [1, 2, 3, 4, 5, 6, 7].map(id =>
  paper({ id, title: `Paper ${id}`, number: `N${id}` })
)

beforeEach(() => {
  openSubmission.mockClear()
  useCardPapers.setState({
    picked: null,
    hidesTitles: false,
    showsScores: false,
  })
})

it('says how to start without any, and leads to the page', async () => {
  show([])
  fireEvent.click(await screen.findByText('Open Submissions'))
  expect(openSubmission).toHaveBeenCalledWith(null)
})

it('shows five, opens one, and says what else needs the user', async () => {
  const late = paper({
    id: 8,
    title: 'Turned down',
    counts: false,
    outcome: 'Rejected',
    needs: 'ChooseNext',
    isMyTurn: true,
  })
  show([...seven, late])
  fireEvent.click(await screen.findByText('Paper 2'))
  expect(openSubmission).toHaveBeenLastCalledWith(2)
  expect(screen.queryByText('Paper 6')).toBeNull()
  expect(screen.queryByText('Turned down')).toBeNull()
  fireEvent.click(screen.getByText('1 more needs you'))
  expect(openSubmission).toHaveBeenLastCalledWith(null)
  expect(screen.getByText('All 7')).toBeInTheDocument()
})

it('is chosen with ticks, five at most, and in the user’s order', async () => {
  show(seven)
  fireEvent.click(await screen.findByText('Choose papers'))
  const tick = (id: number) =>
    screen.getByRole('checkbox', { name: new RegExp(`^Paper ${id},`) })
  expect(tick(6)).toBeDisabled()
  expect(
    screen.getByText('Automatic. 5 fit: take one off to add another.')
  ).toBeVisible()
  expect(tick(1)).toBeChecked()
  fireEvent.click(tick(1))
  expect(useCardPapers.getState().picked).toEqual([2, 3, 4, 5])
  fireEvent.click(tick(6))
  expect(screen.getByText('5 fit. Take one off to add another.')).toBeVisible()
  // With its button, which stays under the finger, and with the keyboard.
  const row = tick(6).closest('div') as HTMLElement
  const up = within(row).getByRole('button', { name: 'Move up: Paper 6' })
  fireEvent.click(up)
  expect(useCardPapers.getState().picked).toEqual([2, 3, 4, 6, 5])
  expect(document.activeElement).toHaveAttribute('data-control', 'up 6')
  fireEvent.keyDown(tick(6), { key: 'ArrowDown', altKey: true })
  expect(useCardPapers.getState().picked).toEqual([2, 3, 4, 5, 6])
  fireEvent.click(screen.getByText('Automatic'))
  expect(useCardPapers.getState().picked).toBeNull()
  fireEvent.keyDown(tick(1), { key: 'Escape' })
  expect(screen.getByText('5 of 7 shown')).toBeInTheDocument()
})

it('hides titles everywhere, and tells two at one venue apart', async () => {
  useCardPapers.setState({ hidesTitles: true })
  const { container } = show([
    paper({ id: 1, title: 'Secret one', number: 'N1' }),
    paper({ id: 2, title: 'Secret two', average: 6.3, scoreMax: 10 }),
  ])
  expect(await screen.findByText('N1')).toBeInTheDocument()
  expect(screen.getByText('sent Oct 8')).toBeInTheDocument()
  expect(container.innerHTML).not.toMatch(/Secret|6\.3/)
})
