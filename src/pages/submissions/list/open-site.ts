/**
 * Opens a submission site in the user's own browser; signing in is done
 * there, and EnvForIO reads nothing of it. Once the user comes back to the
 * window, the list or the paper's page asks what the site says.
 */
import { openUrl } from '@tauri-apps/plugin-opener'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import type { Submission } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { useSubmissionList, type Asked } from './list-store'

/** With its scheme, which people leave out; null when it is no address. */
export function webAddress(site: string): string | null {
  const text = site.trim()
  if (/^https?:\/\/\S+$/i.test(text)) return text
  return /^[^\s/:]+\.[^\s/:]+(?::\d+)?(?:\/\S*)?$/.test(text)
    ? `https://${text}`
    : null
}

/** "openreview.net" */
export function hostOf(site: string): string {
  const address = webAddress(site)
  return address && URL.canParse(address)
    ? new URL(address).host.replace(/^www\./, '')
    : site.trim()
}

let coming: AbortController | null = null // the last site opened

function askOnReturn(asked: Asked[]): void {
  coming?.abort()
  if (asked.length === 0) return
  coming = new AbortController()
  window.addEventListener(
    'focus',
    () => {
      const { page, submissionId } = useUIStore.getState()
      // Still where it was opened: in the list, or on the paper's page.
      const from = asked[0]?.place === 'page' ? asked[0].id : null
      if (page === 'submissions' && submissionId === from)
        useSubmissionList.getState().ask(asked)
    },
    { once: true, signal: coming.signal }
  )
}

export function openSite(site: string, asked: Asked[] = []): void {
  const address = webAddress(site)
  const failed = () => void toast.error(i18n.t('submissions.list.badSite'))
  if (address === null) return failed()
  askOnReturn(asked)
  openUrl(address).catch(failed)
}

/** The sites of some papers, each once, with the venues it is for and the
 *  papers there that still wait for an answer. */
export interface Site {
  site: string
  venues: string[]
  waiting: number[]
}

export function sitesOf(rows: Submission[]): Site[] {
  const sites = new Map<string, Site>()
  for (const s of rows) {
    const address = webAddress(s.site)
    if (address === null) continue
    const key = address.replace(/\/$/, '').toLowerCase()
    const one = sites.get(key) ?? { site: address, venues: [], waiting: [] }
    sites.set(key, {
      site: one.site,
      venues: [...new Set([...one.venues, s.venue])],
      waiting: s.outcome === null ? [...one.waiting, s.id] : one.waiting,
    })
  }
  return [...sites.values()]
}
