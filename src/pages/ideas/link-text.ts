/**
 * A link typed on one line, with or without a name: "https://overleaf.com/…",
 * "Paper draft https://…", "https://… the code". Without one it is called
 * after its site.
 */
const NAMES: Record<string, string> = {
  'github.com': 'GitHub',
  'gitlab.com': 'GitLab',
  'arxiv.org': 'arXiv',
  'wandb.ai': 'Weights & Biases',
  'huggingface.co': 'Hugging Face',
  'openreview.net': 'OpenReview',
  'docs.google.com': 'Google Docs',
  'drive.google.com': 'Google Drive',
}

/** "overleaf.com", or null for what is no web address. */
export function siteOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

/** Where a link goes, short enough for a line: "github.com/me/repo". */
export const placeOf = (url: string): string =>
  url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

function nameOf(site: string): string {
  const own = site.split('.').at(-2) ?? site
  return NAMES[site] ?? own.charAt(0).toUpperCase() + own.slice(1)
}

export function readLink(text: string): { label: string; url: string } | null {
  const words = text.trim().split(/\s+/)
  const isUrl = (word: string) => /^https?:\/\/./i.test(word)
  // "overleaf.com/project/1", as a browser's address bar copies some.
  const isBare = (word: string) => /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(word)
  const found = words.find(isUrl) ?? words.find(isBare)
  if (!found) return null
  const url = isUrl(found) ? found : `https://${found}`
  const site = siteOf(url)
  if (site === null) return null
  const label = words.filter(word => word !== found).join(' ')
  return { label: label || nameOf(site), url }
}
