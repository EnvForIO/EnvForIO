import type { AppCommand } from './types'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { errorText } from '@/api/error-text'
import i18n from '@/i18n/config'

export const windowCommands: AppCommand[] = [
  {
    id: 'window-close',
    labelKey: 'commands.windowClose.label',
    shortcut: 'CmdOrCtrl+W',

    execute: async context => {
      try {
        const appWindow = getCurrentWindow()
        await appWindow.close()
      } catch (error) {
        const message = errorText(error)
        context.showToast(
          i18n.t('toast.error.windowCloseFailed', { message }),
          'error'
        )
      }
    },
  },

  {
    id: 'window-minimize',
    labelKey: 'commands.windowMinimize.label',
    shortcut: 'CmdOrCtrl+M',

    execute: async context => {
      try {
        const appWindow = getCurrentWindow()
        await appWindow.minimize()
      } catch (error) {
        const message = errorText(error)
        context.showToast(
          i18n.t('toast.error.windowMinimizeFailed', { message }),
          'error'
        )
      }
    },
  },

  {
    id: 'window-toggle-maximize',
    labelKey: 'commands.windowToggleMaximize.label',

    execute: async context => {
      try {
        const appWindow = getCurrentWindow()
        await appWindow.toggleMaximize()
      } catch (error) {
        const message = errorText(error)
        context.showToast(
          i18n.t('toast.error.windowMaximizeFailed', { message }),
          'error'
        )
      }
    },
  },

  {
    id: 'window-fullscreen',
    labelKey: 'commands.windowFullscreen.label',
    shortcut: 'F11',

    execute: async context => {
      try {
        const appWindow = getCurrentWindow()
        await appWindow.setFullscreen(true)
      } catch (error) {
        const message = errorText(error)
        context.showToast(
          i18n.t('toast.error.fullscreenEnterFailed', { message }),
          'error'
        )
      }
    },
  },

  {
    id: 'window-exit-fullscreen',
    labelKey: 'commands.windowExitFullscreen.label',
    shortcut: 'Escape',

    execute: async context => {
      try {
        const appWindow = getCurrentWindow()
        await appWindow.setFullscreen(false)
      } catch (error) {
        const message = errorText(error)
        context.showToast(
          i18n.t('toast.error.fullscreenExitFailed', { message }),
          'error'
        )
      }
    },
  },
]
