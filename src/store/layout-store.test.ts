import { beforeEach, describe, expect, it } from 'vitest'
import { useLayoutStore } from './layout-store'

describe('column widths', () => {
  beforeEach(() => {
    localStorage.clear()
    useLayoutStore.setState({ widths: {} })
  })

  it('stay within their limits and are remembered', () => {
    const { setWidth } = useLayoutStore.getState()
    setWidth('sidebar', 9999)
    expect(useLayoutStore.getState().widths.sidebar).toBe(340)
    setWidth('sidebar', 0)
    expect(useLayoutStore.getState().widths.sidebar).toBe(180)
    expect(localStorage.getItem('column-widths')).toBe('{"sidebar":180}')
  })

  it('go back to the first width', () => {
    const { setWidth } = useLayoutStore.getState()
    setWidth('ideas', 400)
    setWidth('ideas', null)
    expect(useLayoutStore.getState().widths.ideas).toBeUndefined()
    expect(localStorage.getItem('column-widths')).toBe('{}')
  })
})
