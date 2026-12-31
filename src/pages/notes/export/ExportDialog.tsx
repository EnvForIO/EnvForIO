/**
 * Exports a note as LaTeX or Markdown, with its papers in a .bib file.
 * Before anything is written it says what will be different, counted in the
 * note itself, and "Show" goes there. The choices are those of last time, the
 * place that of this note; Rust keeps both.
 */
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { FolderOpenIcon } from 'lucide-react'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import {
  askWhere,
  exportNote,
  openExported,
  useDrawings,
  useExportPreview,
  useExportStart,
} from '@/api/note-export'
import { editorAt } from '@/api/notes'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Segmented } from '@/components/ui/segmented'
import { inRow, together } from '@/i18n/words'
import { noteName } from '@/lib/note-path'
import type {
  Difference,
  ExportChoices,
  ExportFormat,
  ExportPreview,
  Said,
} from '@/lib/tauri-bindings'
import { differenceText } from './difference-text'

const FORMATS: ExportFormat[] = ['Latex', 'Markdown']

export function ExportDialog({
  path,
  onClose,
}: {
  path: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { data: start, error } = useExportStart(path)
  const [written, setWritten] = useState<string[] | null>(null)
  const name = noteName(path)
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent
        className="note-export"
        // The chosen format first, not the cross.
        onOpenAutoFocus={e => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="break-words">
            {t(written ? 'noteExport.titleDone' : 'noteExport.title', { name })}
          </DialogTitle>
        </DialogHeader>
        {error && <Banner status="error">{errorText(error)}</Banner>}
        {written ? (
          <Done files={written} onClose={onClose} />
        ) : (
          start && (
            <Ask
              path={path}
              text={start.text}
              first={start.choices}
              onWritten={setWritten}
              onClose={onClose}
            />
          )
        )}
      </DialogContent>
    </Dialog>
  )
}

const saidIn = (error: unknown): Said | null =>
  typeof error === 'object' && error !== null && 'said' in error
    ? (error.said as Said)
    : null
/** The file there cannot be replaced: another name helps. */
const isTaken = (error: unknown) =>
  ['error.noteExport.inUse', 'error.noteExport.readOnly'].includes(
    saidIn(error)?.key ?? ''
  )

function Ask({
  path,
  text,
  first,
  onWritten,
  onClose,
}: {
  path: string
  text: string
  first: ExportChoices
  onWritten: (files: string[]) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [choices, setChoices] = useState(first)
  const [problem, setProblem] = useState<unknown>(null)
  const [isBusy, setIsBusy] = useState(false)
  const isLatex = choices.format === 'Latex'
  const { drawings, error: notDrawn } = useDrawings(text, isLatex)
  const { data: preview, error } = useExportPreview(
    path,
    text,
    choices,
    drawings
  )
  const isDrawing = !drawings && !notDrawn

  const change = (change: Partial<ExportChoices>) => {
    setChoices(now => ({ ...now, ...change }))
    setProblem(null)
  }
  const run = async (chosen: ExportChoices) => {
    if (isBusy || !drawings) return
    setIsBusy(true)
    try {
      onWritten(await exportNote(path, chosen, drawings))
    } catch (error) {
      setProblem(error)
      setIsBusy(false)
    }
  }
  const chooseWhere = async () => {
    try {
      const to = await askWhere(choices)
      if (to) change({ to })
    } catch (error) {
      toast.error(errorText(error))
    }
  }
  const other = { ...choices, to: `${choices.to} 2` }
  const failed = problem ?? error ?? notDrawn

  return (
    <>
      <div className="dialog-scroll grid max-h-[calc(100vh-14rem)] overflow-x-hidden justify-items-start gap-4">
        <Segmented
          label={t('noteExport.format')}
          value={choices.format}
          options={FORMATS.map(format => ({
            value: format,
            label: t(`noteExport.formats.${format}`),
          }))}
          onChange={format => change({ format })}
        />
        {!!failed && (
          <Banner status="error" className="w-full">
            <p>{errorText(failed)}</p>
            {isTaken(failed) && (
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                onClick={() => {
                  change(other)
                  void run(other)
                }}
              >
                {t('noteExport.saveAsOther', { name: nameAt(other.to) })}
              </Button>
            )}
          </Banner>
        )}
        <dl className="grid w-full grid-cols-[fit-content(40%)_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 text-ui">
          {isLatex && (
            <Row label={t('noteExport.content')}>
              <Segmented
                label={t('noteExport.content')}
                value={choices.isWhole ? 'whole' : 'text'}
                options={[
                  { value: 'whole', label: t('noteExport.whole') },
                  { value: 'text', label: t('noteExport.onlyText') },
                ]}
                onChange={value => change({ isWhole: value === 'whole' })}
              />
            </Row>
          )}
          {preview && (
            <Row label={t('noteExport.saveAs')}>
              <div className="flex items-center gap-1">
                <Where preview={preview} />
                <Button
                  size="sm"
                  variant="ghost"
                  className="shrink-0"
                  onClick={() => void chooseWhere()}
                >
                  {t('noteExport.change')}
                </Button>
              </div>
            </Row>
          )}
        </dl>
        {isDrawing && (
          <p role="status" className="text-ui">
            {t('noteExport.drawing')}
          </p>
        )}
        {preview && !isDrawing && (
          <Differences
            preview={preview}
            choices={choices}
            onShow={place => {
              onClose()
              // Once the dialog has given the focus back.
              setTimeout(() => editorAt(path)?.show(place.from, place.to), 50)
            }}
          />
        )}
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          {t('noteExport.cancel')}
        </Button>
        <Button
          autoFocus
          loading={isBusy || isDrawing}
          onClick={() => void (preview && run(choices))}
        >
          {t('noteExport.export')}
        </Button>
      </DialogFooter>
    </>
  )
}

const nameAt = (path: string) => path.split(/[\\/]/).at(-1) ?? path

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  )
}

/** The files and their folder, and which of them are there already. */
function Where({
  preview: { files, pictures, folder },
}: {
  preview: ExportPreview
}) {
  const { t } = useTranslation()
  const replaced = files.filter(file => file.replaces).map(file => file.name)
  return (
    <div className="min-w-0 flex-1">
      {files.map(({ name }) => (
        <p key={name} className="truncate font-semibold" title={name}>
          {name}
        </p>
      ))}
      {pictures.length > 0 && (
        <p title={pictures.join('\n')}>
          {t('noteExport.pictures', { count: pictures.length })}
        </p>
      )}
      <p className="truncate text-xs text-muted-foreground" title={folder}>
        {t('noteExport.inFolder', { folder })}
      </p>
      {replaced.length > 0 && (
        <p className="text-xs text-soon">
          {t('noteExport.replaces', {
            count: replaced.length,
            files: inRow(...replaced),
          })}
        </p>
      )}
    </div>
  )
}

function Differences({
  preview: { differences, needsXelatex },
  choices: { format, isWhole },
  onShow,
}: {
  preview: ExportPreview
  choices: ExportChoices
  onShow: (place: NonNullable<Difference['place']>) => void
}) {
  const { t } = useTranslation()
  const what =
    format !== 'Latex' ? format : isWhole ? 'LatexWhole' : 'LatexText'
  return (
    <section className="w-full">
      <h3 className="font-semibold">{t('noteExport.differentTitle')}</h3>
      <DialogDescription className="mt-0.5 text-xs">
        {together(
          t(`noteExport.about.${what}`),
          differences.length === 0 && t('noteExport.nothingLost'),
          needsXelatex && t('noteExport.xelatex')
        )}
      </DialogDescription>
      <ul className="mt-1 text-ui">
        {differences.map(difference => {
          const text = differenceText(difference)
          return (
            <li
              key={difference.kind}
              className="flex items-baseline gap-3 py-0.5"
            >
              <span className="min-w-0 break-words">{text}</span>
              {difference.place && (
                <Button
                  size="sm"
                  variant="link"
                  className="ms-auto -me-2 h-6 shrink-0 px-2"
                  aria-label={t('noteExport.showIn', { what: text })}
                  onClick={() => difference.place && onShow(difference.place)}
                >
                  {t('noteExport.show')}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Done({ files, onClose }: { files: string[]; onClose: () => void }) {
  const { t } = useTranslation()
  const [first] = files
  const texts = files.filter(file => !file.endsWith('.png'))
  const pictures = files.length - texts.length
  const open = (inFolder: boolean) => {
    if (first === undefined) return
    openExported(first, inFolder).catch((error: unknown) =>
      toast.error(errorText(error))
    )
  }
  return (
    <>
      <Banner status="success">
        <p className="font-semibold break-words">
          {t('noteExport.ready', {
            count: texts.length,
            files: inRow(...texts.map(nameAt)),
          })}
        </p>
        {pictures > 0 && <p>{t('noteExport.pictures', { count: pictures })}</p>}
        <p className="break-all text-muted-foreground">
          {first?.slice(0, -nameAt(first).length - 1)}
        </p>
      </Banner>
      <DialogFooter className="sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => open(true)}>
            <FolderOpenIcon />
            {t('noteExport.showInFolder')}
          </Button>
          <Button variant="ghost" onClick={() => open(false)}>
            {t('noteExport.open')}
          </Button>
        </div>
        <Button autoFocus onClick={onClose}>
          {t('noteExport.done')}
        </Button>
      </DialogFooter>
    </>
  )
}
