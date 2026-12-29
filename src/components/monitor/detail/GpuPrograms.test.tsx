/** Whose a program on a GPU is, said as on Runs. */
import { expect, it, vi } from 'vitest'
import type { GpuProcess } from '@/lib/tauri-bindings'
import { render, screen } from '@/test/test-utils'
import { GpuPrograms } from './GpuPrograms'

vi.mock('@/api/monitor', () => ({ useMyNames: () => ({ data: ['root'] }) }))

const program = (pid: number, more: Partial<GpuProcess>): GpuProcess => ({
  pid,
  user: 'ann',
  gpuMemory: 1,
  runningSecs: null,
  mine: false,
  name: 'secret.py',
  job: 0,
  code: null,
  ...more,
})

it('calls the user You, with the script, and never tells another one', () => {
  render(
    <GpuPrograms
      processes={[
        program(1, { mine: true, user: 'me', name: 'train.py' }),
        program(2, { user: 'root', name: '' }),
        program(3, {}),
        program(4, { user: '' }),
      ]}
    />
  )
  const said = screen.getAllByRole('button').map(b => b.textContent)
  expect(said).toEqual(['Youtrain.py', 'You', 'ann', 'Other user'])
  expect(screen.getByRole('button', { name: 'ann: Copy PID 3' })).toBeVisible()
})
