/**
 * An event's description: plain text of others, so nothing in it is ever
 * loaded or run. Its web addresses open in the browser on a click, and the
 * tip has the whole address.
 */
import { openUrl } from '@tauri-apps/plugin-opener'
import { tip } from '@/lib/tip'
import { splitLinks } from './split-links'

export function LinkedText({ text }: { text: string }) {
  return splitLinks(text).map((part, i) =>
    part.isLink ? (
      <button
        key={i}
        type="button"
        {...tip(part.text)}
        onClick={() => void openUrl(part.text)}
        className="inline rounded-sm text-start break-all text-primary hover:underline"
      >
        {part.text.length > 60 ? `${part.text.slice(0, 57)}…` : part.text}
      </button>
    ) : (
      part.text
    )
  )
}
