import { useState, useEffect, useRef } from 'react'
import { emit, listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { commands } from '@/lib/tauri-bindings'
import { logger } from '@/lib/logger'
import { useTranslation } from 'react-i18next'
import { TASKS_CHANGED } from '@/api/tasks'
import { Kbd } from '@/components/ui/kbd'
import { Segmented } from '@/components/ui/segmented'

type Kind = 'Task' | 'Idea'

/** Dismiss the quick pane window, logging any errors */
async function dismissQuickPane() {
  const result = await commands.dismissQuickPane()
  if (result.status === 'error') {
    logger.error('Failed to dismiss quick pane', { error: result.error })
  }
}

/**
 * QuickPaneApp - A minimal floating window for quick text entry.
 *
 * This component demonstrates the quick pane pattern:
 * - Single text input with submit on Enter
 * - Creates a task in My Day, or an idea, and tells other windows to refetch
 * - Tab switches between Task and Idea without leaving the text; it always
 *   opens on Task
 * - Theme synced with main window via localStorage
 * - Hides window on submit or Escape
 */
// Apply theme from localStorage to document
function applyTheme() {
  const theme = localStorage.getItem('ui-theme') || 'system'
  const root = document.documentElement

  root.classList.remove('light', 'dark')

  if (theme === 'system') {
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
      .matches
      ? 'dark'
      : 'light'
    root.classList.add(systemTheme)
  } else {
    root.classList.add(theme)
  }
}

export default function QuickPaneApp() {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [kind, setKind] = useState<Kind>('Task')
  const inputRef = useRef<HTMLInputElement>(null)

  // Apply theme on mount and listen for theme changes from main window
  useEffect(() => {
    applyTheme()

    const unlisten = listen('theme-changed', () => {
      applyTheme()
    })

    return () => {
      unlisten.then(fn => fn())
    }
  }, [])

  // Focus input when window becomes visible, hide on blur
  useEffect(() => {
    const currentWindow = getCurrentWindow()
    const unlisten = currentWindow.onFocusChanged(
      async ({ payload: focused }) => {
        // Set as it hides, not only as it shows, so the next opening does
        // not flash the last choice.
        setKind('Task')
        if (focused) {
          // Re-apply theme in case it changed while hidden
          applyTheme()
          inputRef.current?.focus()
        } else {
          // Hide window when it loses focus (dismiss on blur)
          // Use dismiss command for consistent behavior (no animation)
          await dismissQuickPane()
        }
      }
    )

    return () => {
      unlisten.then(fn => fn())
    }
  }, [])

  // Handle Escape key to dismiss
  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault() // Prevent system "boop" sound
        await dismissQuickPane()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (text.trim()) {
      // Quick capture: a new idea, or a task in My Day ("14:00-15:00 meeting"
      // keeps its time).
      const result =
        kind === 'Idea'
          ? await commands.createIdea(text.trim())
          : await commands.createTask(text.trim(), 'MyDay')
      if (result.status === 'error') {
        logger.error('Quick capture failed', { error: result.error })
      } else {
        await emit(TASKS_CHANGED) // both kinds, see useTaskSync
        setText('')
      }
    }

    // Use dismiss command to avoid space switching on macOS
    await dismissQuickPane()
  }

  const choose = (next: Kind) => {
    setKind(next)
    inputRef.current?.focus() // a click on the switch must not stop the typing
  }

  const handleTab = (e: React.KeyboardEvent) => {
    // While an input method composes, Tab picks among its candidates.
    if (e.key !== 'Tab' || e.nativeEvent.isComposing) return
    e.preventDefault()
    choose(kind === 'Task' ? 'Idea' : 'Task')
  }

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={handleTab}
      className="flex h-screen w-screen items-center gap-3 rounded-[var(--app-corner-radius)] border border-border bg-background px-5 shadow-lg"
    >
      <input
        ref={inputRef}
        type="text"
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder={
          kind === 'Task'
            ? t('quickCapture.placeholder')
            : t('quickCapture.ideaPlaceholder')
        }
        className="min-w-0 flex-1 bg-transparent text-lg text-foreground placeholder:text-muted-foreground outline-none"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <Kbd>{t('quickCapture.switchKey')}</Kbd>
      <Segmented<Kind>
        value={kind}
        options={[
          { value: 'Task', label: t('quickCapture.Task') },
          { value: 'Idea', label: t('quickCapture.Idea') },
        ]}
        onChange={choose}
        label={t('quickCapture.kind')}
      />
    </form>
  )
}
