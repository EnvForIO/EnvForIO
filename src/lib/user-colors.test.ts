import { describe, expect, it } from 'vitest'
import { shown, stored, USER_COLORS, withShown } from './user-colors'

describe('user colours', () => {
  it('survive being kept and shown again', () => {
    for (const { color } of USER_COLORS)
      expect(shown(stored(color))).toBe(color)
  })

  it('from older palettes become the nearest one', () => {
    const now = (hex: string) => shown(hex).slice(11, -1)
    expect(now('#3b82f6')).toBe('blue')
    expect(now('#10b981')).toBe('jade')
    expect(now('#34c759')).toBe('jade')
    expect(now('#f59e0b')).toBe('sand')
    expect(now('#ef4444')).toBe('terracotta')
    expect(now('#8b5cf6')).toBe('violet')
    expect(now('#ec4899')).toBe('orchid')
    expect(now('#64748b')).toBe('slate')
    expect(now('#8e8e93')).toBe('slate')
  })

  it('leave rows without a colour alone', () => {
    expect(withShown([{ color: null }])).toEqual([{ color: null }])
  })
})
