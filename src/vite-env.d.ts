/// <reference types="vite/client" />

declare const __APP_VERSION__: string

/** The start guard, an inline script in index.html. */
interface Window {
  startWorked: () => void
  startFailed: (reason: unknown) => void
}
