/**
 * An old answer that lands after a list was left must not count as fresh, and
 * all goes on without a network.
 */
import {
  MutationObserver,
  onlineManager,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { queryClient } from './query-client'

it('asks again when a list is opened, although an old answer landed late', async () => {
  const answers: ((rows: string) => void)[] = []
  function List() {
    const { data } = useQuery({
      queryKey: ['papers', 'list'],
      queryFn: () => new Promise<string>(done => answers.push(done)),
    })
    return <p>{data}</p>
  }
  const page = () => (
    <QueryClientProvider client={queryClient}>
      <List />
    </QueryClientProvider>
  )

  const first = render(page())
  first.unmount()
  void queryClient.invalidateQueries({ queryKey: ['papers'] }) // an undo
  answers[0]?.('without the paper')
  await expect.poll(() => queryClient.isFetching()).toBe(0)
  render(page())
  expect(answers).toHaveLength(2)
  answers[1]?.('with the paper')
  expect(await screen.findByText('with the paper')).toBeVisible()
})

it('reads and saves without a network', async () => {
  onlineManager.setOnline(false)
  const done = Promise.all([
    queryClient.fetchQuery({ queryKey: ['tasks'], queryFn: () => 'read' }),
    new MutationObserver(queryClient, {
      mutationFn: () => Promise.resolve('saved'),
    }).mutate(),
  ])
  expect(await done).toEqual(['read', 'saved'])
  onlineManager.setOnline(true)
})
