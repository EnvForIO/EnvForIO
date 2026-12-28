/**
 * Importing .ics files, on the calendar page: takes files dropped anywhere on
 * it, and shows the dialog for whatever waits in the store, one after the
 * other.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useIcsImport } from '@/store/ics-import-store'
import { ImportDialog } from './ImportDialog'

const isIcs = (file: File) =>
  /\.(ics|ical|ifb|icalendar)$/i.test(file.name) ||
  file.type === 'text/calendar'

const MOST_BYTES = 30 * 1024 * 1024 // as Rust, `domain::ics::MAX_BYTES`

export function IcsImport() {
  const { t } = useTranslation()
  const offer = useIcsImport(state => state.offer)
  const first = useIcsImport(state => state.waiting[0])
  const [isOver, setIsOver] = useState(false)

  // What waits belongs to this visit of the calendar.
  useEffect(() => () => useIcsImport.getState().clear(), [])

  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      e.dataTransfer?.types.includes('Files') ?? false
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setIsOver(true)
    }
    const leave = (e: DragEvent) => {
      if (e.relatedTarget === null) setIsOver(false) // out of the window
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault() // else the window would open the file
      setIsOver(false)
      const files = [...(e.dataTransfer?.files ?? [])]
      const wanted = files.filter(isIcs)
      if (wanted.length < files.length) toast.error(t('import.notIcs'))
      const small = wanted.filter(file => file.size <= MOST_BYTES)
      if (small.length < wanted.length) toast.error(t('import.tooLarge'))
      void Promise.all(
        small.map(async file => ({
          type: 'Bytes' as const,
          name: file.name,
          bytes: Array.from(new Uint8Array(await file.arrayBuffer())),
        }))
      ).then(sources => offer(sources))
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [offer, t])

  return (
    <>
      {isOver && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-(--backdrop)">
          <p className="rounded-xl bg-popover px-6 py-4 text-ui font-semibold shadow-xl">
            {t('import.drop')}
          </p>
        </div>
      )}
      {first && <ImportDialog key={first.id} offer={first} />}
    </>
  )
}
