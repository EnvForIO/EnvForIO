/**
 * A new note from a template: what it is filled from, its name, where it goes
 * and how it begins. Nothing is written before "Create note". A note of that
 * name, or about the same run, is opened as it is.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  createFromTemplate,
  useNoteDraft,
  useNoteTemplates,
} from '@/api/note-templates'
import { errorText } from '@/api/error-text'
import { NotePeek } from '@/components/note-editor'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { folderOf, noteName } from '@/lib/note-path'
import type {
  NoteDraft,
  NoteTemplate,
  TemplateChoice,
} from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { FillFrom } from './FillFrom'
import { useTemplateStore } from './template-store'

const PREVIEWED = 2000 // characters

export function TemplateDialog() {
  const asked = useTemplateStore(state => state.asked)
  const ask = useTemplateStore(state => state.ask)
  const { data } = useNoteTemplates()
  const template = data?.templates.find(({ path }) => path === asked)
  if (!template) return null
  return (
    <Dialog open onOpenChange={open => !open && ask(null)}>
      <DialogContent aria-describedby={undefined}>
        <Form key={template.path} template={template} />
      </DialogContent>
    </Dialog>
  )
}

function Form({ template }: { template: NoteTemplate }) {
  const { t } = useTranslation()
  const { kind } = template
  const nameId = useId()
  const ask = useTemplateStore(state => state.ask)
  const [about, setAbout] = useState<TemplateChoice | null>(null)
  const [title, setTitle] = useState(template.noteName ?? '')
  const [isMaking, setIsMaking] = useState(false)
  const wish = {
    template: template.path,
    title,
    about: about?.target ?? null,
    folder: folderOf(useUIStore.getState().notePath ?? ''),
  }
  const { data: draft, error } = useNoteDraft(wish)
  const hasName = !!draft && (draft.path !== null || draft.there !== null)

  const make = async () => {
    if (isMaking || !hasName) return
    setIsMaking(true)
    // The note takes the focus: the dialog must not give it back after that.
    if (await createFromTemplate(template, wish)) ask(null)
    setIsMaking(false)
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={e => {
        e.preventDefault()
        void make()
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {t('templates.newFrom', { template: template.name })}
        </DialogTitle>
      </DialogHeader>
      {kind && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="template-from" className="text-ui font-medium">
            {t('templates.fillFrom')}
          </label>
          <FillFrom kind={kind} chosen={about} onPick={setAbout} />
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={nameId} className="text-ui font-medium">
          {t('templates.name')}
        </label>
        <Input
          id={nameId}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder={
            kind ? t(`templates.nameAs.${kind}`) : t('templates.nameAbout')
          }
        />
        <p role="status" className="min-h-5 text-xs text-muted-foreground">
          {error ? errorText(error) : draft && <Goes draft={draft} />}
        </p>
      </div>
      <div
        tabIndex={0}
        aria-label={t('templates.preview')}
        className="h-56 overflow-y-auto rounded-md bg-muted px-4 py-3 text-ui [scrollbar-width:thin]"
      >
        {draft && <NotePeek text={draft.text.slice(0, PREVIEWED)} />}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => ask(null)}>
          {t('notes.cancel')}
        </Button>
        <Button type="submit" disabled={!hasName || isMaking}>
          {t(draft?.there ? 'templates.open' : 'templates.create')}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** Where the note goes, or that it is there. */
function Goes({ draft }: { draft: NoteDraft }) {
  const { t } = useTranslation()
  const { there, isIts, path, folder } = draft
  if (there !== null)
    return t(isIts ? 'templates.isIts' : 'templates.isThere', {
      name: noteName(there),
    })
  const to = path === null ? folder : path.replace(/\.md$/i, '')
  if (to === '') return null
  return t('templates.goesTo', { path: to.split('/').join(' / ') })
}
