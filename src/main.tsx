/**
 * The single entry point for every EnvForIO window.
 *
 * All windows load index.html; Rust opens each one with `?window=<name>`
 * and this file mounts the matching view. Windows are imported lazily so
 * each one only loads its own code and styles. A start that fails is
 * reported to the guard in index.html, which reloads once, then says so.
 */
import ReactDOM from 'react-dom/client'
import { startLanguage } from './i18n/start'
import { disableBrowserMenu } from './lib/browser-menu'
import { quietWhileComposing } from './lib/keys'
import { startTextSize } from './lib/text-size'

disableBrowserMenu()
startTextSize()
quietWhileComposing()

const windowName =
  new URLSearchParams(window.location.search).get('window') ?? 'main'
const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement,
  // An error no boundary caught: React has emptied the window.
  { onUncaughtError: error => window.startFailed(error) }
)

async function mount(): Promise<void> {
  // A plain browser in development (design checks): answer the backend
  // from recorded data. Tree-shaken out of production builds.
  if (import.meta.env.DEV && !('__TAURI_INTERNALS__' in window)) {
    const { installBrowserMock } = await import('./dev/browser-mock')
    installBrowserMock()
  }
  const language = startLanguage() // beside the window's code, not after it
  if (/^(duo|card)-/.test(windowName)) {
    const { renderDuo } = await import('./windows/duo')
    await language
    renderDuo(root, windowName)
    return
  }
  if (windowName === 'quick-pane') {
    const { renderQuickPane } = await import('./windows/quick-pane')
    await language
    renderQuickPane(root)
    return
  }
  if (windowName === 'tray-menu') {
    const { renderTrayMenu } = await import('./windows/tray-menu')
    await language
    renderTrayMenu(root)
    return
  }
  const { renderMain } = await import('./windows/main')
  await language
  renderMain(root)
}

// mount() rejects when a script or style file of the window does not load.
mount().then(window.startWorked, window.startFailed)
