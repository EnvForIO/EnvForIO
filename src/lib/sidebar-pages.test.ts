import { beforeEach, describe, expect, it } from 'vitest'
import { useUIStore } from '@/store/ui-store'
import { openStartPage, rememberStartPage } from './sidebar-pages'

describe('openStartPage', () => {
  beforeEach(() => {
    localStorage.clear()
    useUIStore.getState().selectView('MyDay')
  })

  it('opens the remembered page at once, without asking Rust', () => {
    rememberStartPage('monitor')
    openStartPage()
    expect(useUIStore.getState().page).toBe('monitor')
  })

  it('opens a remembered task list', () => {
    rememberStartPage('important')
    openStartPage()
    expect(useUIStore.getState()).toMatchObject({
      page: null,
      selectedView: 'Important',
    })
  })

  it.each([null, '', 'gone', 'toString'])(
    'opens My Day when %j is remembered',
    value => {
      if (value !== null) localStorage.setItem('ui-start-page', value)
      openStartPage()
      expect(useUIStore.getState()).toMatchObject({
        page: null,
        selectedView: 'MyDay',
      })
    }
  )
})
