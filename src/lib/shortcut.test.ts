import { describe, expect, it, vi } from 'vitest'
import { getPlatform } from '@/hooks/use-platform'
import { navigationCommands } from './commands/navigation-commands'
import { windowCommands } from './commands/window-commands'
import { formatShortcutForDisplay } from './shortcut'

vi.mock('@/hooks/use-platform', () => ({ getPlatform: vi.fn() }))

describe('formatShortcutForDisplay', () => {
  it('writes Ctrl on Windows and Linux, ⌘ on macOS', () => {
    vi.mocked(getPlatform).mockReturnValue('windows')
    expect(formatShortcutForDisplay('CmdOrCtrl+1')).toBe('Ctrl+1')
    expect(formatShortcutForDisplay('CommandOrControl+Shift+.')).toBe(
      'Ctrl+Shift+.'
    )
    vi.mocked(getPlatform).mockReturnValue('linux')
    expect(formatShortcutForDisplay('CmdOrCtrl+,')).toBe('Ctrl+,')
    vi.mocked(getPlatform).mockReturnValue('macos')
    expect(formatShortcutForDisplay('CmdOrCtrl+1')).toBe('⌘1')
  })

  it('leaves no Mac symbol in any command shown on Windows', () => {
    vi.mocked(getPlatform).mockReturnValue('windows')
    const shown = [...navigationCommands, ...windowCommands].map(c =>
      formatShortcutForDisplay(c.shortcut ?? '')
    )
    expect(shown.join(' ')).toContain('Ctrl+W')
    expect(shown.join(' ')).not.toMatch(/[⌘⌃⌥⇧]/)
  })
})
