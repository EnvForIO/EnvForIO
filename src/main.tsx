/**
 * The single entry point for every EnvForIO window.
 *
 * All windows load index.html; Rust opens each one with `?window=<name>`
 * and this file mounts the matching view. Windows are imported lazily so
 * each one only loads its own code and styles. A start that fails is
 * reported to the guard in index.html, which reloads once, then says so.
 */
import ReactDOM from 'react-dom/client'
import { disableBrowserMenu } from './lib/browser-menu'
import { startTextSize } from './lib/text-size'

disableBrowserMenu()
startTextSize()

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
  if (windowName === 'duo-capsule' || windowName === 'duo-card') {
    const { renderDuo } = await import('./windows/duo')
    renderDuo(root, windowName === 'duo-capsule' ? 'capsule' : 'card')
    return
  }
  if (windowName === 'quick-pane') {
    const { renderQuickPane } = await import('./windows/quick-pane')
    renderQuickPane(root)
    return
  }
  if (windowName === 'tray-menu') {
    const { renderTrayMenu } = await import('./windows/tray-menu')
    renderTrayMenu(root)
    return
  }
  const { renderMain } = await import('./windows/main')
  renderMain(root)
}

// mount() rejects when a script or style file of the window does not load.
mount().then(window.startWorked, window.startFailed)
