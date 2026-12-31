/**
 * Exports (CSV, ICS) and saving the year-review card as PNG. Each asks where
 * to save with the system dialog, then Rust writes the file. Returns false
 * when the user cancels the dialog.
 */
import { useQuery } from '@tanstack/react-query'
import { invoke } from '@tauri-apps/api/core'
import { save } from '@tauri-apps/plugin-dialog'
import { toBlob } from 'html-to-image'
import i18n from '@/i18n/config'
import { commands, unwrapResult, type ExportScope } from '@/lib/tauri-bindings'

export function useExport(scope: ExportScope, enabled: boolean) {
  return useQuery({
    queryKey: ['tasks', 'export', scope] as const,
    queryFn: async () => unwrapResult(await commands.getExport(scope)),
    enabled,
  })
}

/** A file name from the export title: "2026-11-16 – 2026-11-22" -> "envforio-2026-11-16-2026-11-22". */
const fileName = (title: string, ext: string) =>
  `envforio-${title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}.${ext}`

async function ask(title: string, ext: string, label: string) {
  return save({
    defaultPath: fileName(title, ext),
    filters: [{ name: label, extensions: [ext] }],
  })
}

export async function exportCsv(scope: ExportScope, title: string) {
  const path = await ask(title, 'csv', 'CSV')
  if (!path) return false
  unwrapResult(await commands.exportCsv(scope, path))
  return true
}

export async function exportIcs(scope: ExportScope, title: string) {
  const path = await ask(title, 'ics', 'iCalendar')
  if (!path) return false
  unwrapResult(await commands.exportIcs(scope, path))
  return true
}

/** As bare bytes: a list of numbers would hold the window up for a second. So
 *  it is not among the typed commands; what it throws is an AppError. */
const write = (path: string, png: ArrayBuffer) =>
  invoke<null>('save_image', png, {
    headers: { path: encodeURIComponent(path) },
  })

/** Saves a picture as PNG under a name like `name`; the path it went to, or
 *  null when the user cancels. */
export async function savePicture(png: Blob, name: string) {
  const path = await save({
    // Without the signs Windows takes in no name.
    defaultPath: `${name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-')}.png`,
    filters: [{ name: 'PNG', extensions: ['png'] }],
  })
  if (path) await write(path, await png.arrayBuffer())
  return path
}

/** Render a DOM node to PNG and save it (the year-review share card). */
export async function exportPng(node: HTMLElement, title: string) {
  const path = await ask(title, 'png', 'PNG')
  if (!path) return false
  // Not toPng: our policy lets no fetch() read the data: address it gives.
  const png = await toBlob(node, { pixelRatio: 2 })
  if (!png) throw new Error(i18n.t('export.notDrawn'))
  await write(path, await png.arrayBuffer())
  return true
}
