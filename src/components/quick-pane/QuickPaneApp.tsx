import { useState, useEffect, useRef } from 'react'
import { emit, listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { commands } from '@/lib/tauri-bindings'
import { logger } from '@/lib/logger'
import { useTranslation } from 'react-i18next'
import { errorText } from '@/api/papers'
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
 * Saves an idea, or a task in My Day ("14:00-15:00 meeting" keeps its time).
 * Resolves to what went wrong, or null.
 */
async function save(kind: Kind, text: string): Promise<string | null> {
  try {
    const result =
      kind === 'Idea'
        ? await commands.createIdea(text)
        : await commands.createTask(text, 'MyDay')
    if (result.status === 'ok') return null
    throw result.error
  } catch (error) {
    logger.error('Quick capture failed', { error })
    return errorText(error)
  }
}

/**
 * QuickPaneApp - A minimal floating window for quick text entry.
 *
 * This component demonstrates the quick pane pattern:
 * - Single text input with submit on Enter
 * - Creates a task in My Day, or an idea, and tells other windows to refetch
 * - Tab switches between Task and Idea without leaving the text; it opens on
 *   Task, unless unsent text is still there, which keeps its kind
 * - Theme synced with main window via localStorage
 * - Hides window on submit or Escape; stays open when saving failed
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
  const [problem, setProblem] = useState<string | null>(null)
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
        // not flash the last choice. Unsent text keeps its kind: an idea must
        // not be filed as a task later.
        if (inputRef.current?.value.trim() === '') setKind('Task')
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
      const failure = await save(kind, text.trim())
      setProblem(failure)
      if (failure !== null) return // stay open, with the text
      setText('')
      setKind('Task') // not left to the blur event, which may not come
      await emit(TASKS_CHANGED) // both kinds, see useTaskSync
    }

    // Use dismiss command to avoid space switching on macOS
    await dismissQuickPane()
  }

  const focusText = () => inputRef.current?.focus()

  const choose = (next: Kind) => {
    setKind(next)
    focusText()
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
      <div className="min-w-0 flex-1">
        <input
          ref={inputRef}
          autoFocus // Tab must reach the form even before the window's focus event
          type="text"
          value={text}
          onChange={e => {
            setText(e.target.value)
            setProblem(null)
          }}
          placeholder={
            kind === 'Task'
              ? t('quickCapture.placeholder')
              : t('quickCapture.ideaPlaceholder')
          }
          className="w-full bg-transparent text-lg text-foreground placeholder:text-muted-foreground outline-none"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        {problem !== null && (
          <p role="alert" className="truncate text-xs text-destructive">
            {t('quickCapture.failed', { problem })}
          </p>
        )}
      </div>
      <Kbd>{t('quickCapture.switchKey')}</Kbd>
      {/* Any click here, also on the option already chosen, must not stop the typing. */}
      <div onClick={focusText}>
        <Segmented<Kind>
          value={kind}
          options={[
            { value: 'Task', label: t('quickCapture.Task') },
            { value: 'Idea', label: t('quickCapture.Idea') },
          ]}
          onChange={choose}
          label={t('quickCapture.kind')}
        />
      </div>
    </form>
  )
}
