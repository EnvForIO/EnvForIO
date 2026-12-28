import { describe, expect, it } from 'vitest'
import i18n from '@/i18n/config'
import { whySilent } from './silence'

const t = i18n.t.bind(i18n)
const lab = { kind: 'ssh' as const, host: 'lab' }

describe('why a machine does not answer', () => {
  it.each([
    [
      'ssh: Could not resolve hostname lab: No such host is known.',
      /^Name not found/,
    ],
    ['me@lab: Permission denied (publickey,password).', /ssh lab/],
    ['Host key verification failed.', /host key/],
    ['ssh: connect to host lab port 22: Connection timed out', /VPN/],
    ['ssh: connect to host lab port 22: Connection refused', /refused/],
    ['The connection closed.', /lost/],
    ['client_loop: send disconnect: Connection reset', /lost/],
  ])('%s', (error, said) => {
    expect(whySilent(error, lab, t)).toMatch(said)
  })

  it('shows what it does not know as it came', () => {
    expect(whySilent('Bad configuration option', lab, t)).toBe(
      'Bad configuration option'
    )
    expect(whySilent(undefined, lab, t)).toBe('')
  })
})
