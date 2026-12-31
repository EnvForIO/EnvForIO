/**
 * What is behind a link in a note: the beginning of another note, a paper, an
 * idea, a project or a run (`RunCard`). It only looks things up: a note that is missing is not
 * made, and nothing is kept from Zotero, as a click on the link would do.
 * Quick answers show at once; for a slow one it says "Reading" after a moment.
 */
import { inRow } from '@/i18n/words'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToday } from '@/api/tasks'
import { useIdea, useIdeaNotes } from '@/api/ideas'
import { useLinkBehind, useNotePeek } from '@/api/notes'
import { usePaper } from '@/api/papers'
import { useProjects } from '@/api/projects'
import { useZoteroItem } from '@/api/zotero'
import { NotePeek } from '@/components/note-editor'
import { folderOf, headingOf, noteName } from '@/lib/note-path'
import type { LinkTarget, Paper, ZoteroItem } from '@/lib/tauri-bindings'
import { dateInText, shortDate } from '@/pages/tasks/dates'
import { saysItsName } from './own-title'
import { RunCard } from './RunCard'

const SLOW = 150 // ms
const MOST_AUTHORS = 3
const LONGEST = 400 // characters of the user's notes on a paper or an idea

/** "Reading", but not for an answer that comes at once. */
function Reading() {
  const { t } = useTranslation()
  const [isSlow, setIsSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW)
    return () => clearTimeout(timer)
  }, [])
  return isSlow && <Quiet>{t('linkCard.reading')}</Quiet>
}

const Quiet = ({ children }: { children: React.ReactNode }) => (
  <p className="text-xs text-muted-foreground">{children}</p>
)

/** A title, a line of facts and the beginning of a text. */
function About({
  title,
  facts,
  text = '',
  definitions,
}: {
  title: string
  facts: (string | number | null | false | undefined)[]
  text?: string
  definitions?: string | undefined
}) {
  const line = inRow(...facts)
  return (
    <div className="flex flex-col gap-1">
      <p className="line-clamp-2 text-ui font-medium">{title}</p>
      {line && <Quiet>{line}</Quiet>}
      {text.trim() && (
        <div className="mt-2">
          <NotePeek text={text} definitions={definitions} />
        </div>
      )}
    </div>
  )
}

export function LinkCard({ from, target }: { from: string; target: string }) {
  const isWeb = /^(?:https?|mailto):/i.test(target)
  return isWeb ? (
    <p className="text-xs break-all">{target}</p>
  ) : (
    <Behind from={from} target={target} />
  )
}

function Behind({ from, target }: { from: string; target: string }) {
  const { t } = useTranslation()
  const { data: link, error } = useLinkBehind(from, target)
  if (error) return <Quiet>{t('linkCard.unreadable')}</Quiet>
  if (!link) return <Reading />
  return <AboutTarget link={link} heading={headingOf(target)} />
}

/** What a link leads to, in short. Also on the graph of the notes. */
export function AboutTarget({
  link,
  heading,
  isNamedOnce = false,
}: {
  link: LinkTarget
  heading?: string
  isNamedOnce?: boolean // without a note's name at the start of its text
}) {
  const { t } = useTranslation()
  switch (link.type) {
    case 'Note':
      return (
        <Note path={link.path} heading={heading} isNamedOnce={isNamedOnce} />
      )
    case 'Paper':
      return <OwnPaper id={link.id} />
    case 'ZoteroItem':
      return <InZotero itemKey={link.key} />
    case 'Idea':
      return <Idea id={link.id} />
    case 'Project':
      return <Project id={link.id} />
    case 'Run':
      return <RunCard id={link.id} />
    case 'File':
      return (
        <About
          title={link.path.split('/').pop() ?? link.path}
          facts={[t('linkCard.file')]}
        />
      )
    case 'Missing':
      return <Quiet>{t('linkCard.missing')}</Quiet>
    case 'Gone':
      return <Quiet>{t('notes.linkGone')}</Quiet>
  }
}

function Note({
  path,
  heading,
  isNamedOnce,
}: {
  path: string
  heading?: string
  isNamedOnce: boolean
}) {
  const { t } = useTranslation()
  const today = useToday()
  const { data: note, error } = useNotePeek(path, heading || null)
  if (error) return <Quiet>{t('linkCard.unreadable')}</Quiet>
  if (!note) return <Reading />
  if (note.heading !== null)
    return (
      <About
        title={note.heading}
        facts={[
          t('links.inNote', { note: noteName(path) }),
          note.changedOn && shortDate(note.changedOn, today),
        ]}
        text={note.text}
      />
    )
  if (heading)
    return (
      <About
        title={noteName(path)}
        facts={[t('links.noSuchHeading', { heading })]}
      />
    )
  const isTwice = isNamedOnce && saysItsName(note.text, noteName(path))
  return (
    <About
      title={noteName(path)}
      facts={[
        folderOf(path),
        note.changedOn && shortDate(note.changedOn, today),
      ]}
      text={isTwice ? note.text.replace(/^\s*#+[ \t].*\n?/, '') : note.text}
      definitions={note.definitions}
    />
  )
}

function PaperFacts({
  paper,
  status,
  notes,
}: {
  paper: Pick<Paper | ZoteroItem, 'title' | 'authors' | 'venue' | 'year'>
  status: Paper['status'] | undefined
  notes: string | undefined
}) {
  const { t } = useTranslation()
  const more = paper.authors.length - MOST_AUTHORS
  const authors = paper.authors.slice(0, MOST_AUTHORS).join(', ')
  return (
    <About
      title={paper.title || t('library.untitled')}
      facts={[
        more > 0 ? t('linkCard.andMore', { authors, count: more }) : authors,
        paper.venue,
        paper.year,
        status && t(`papers.status.${status}`),
      ]}
      text={notes?.slice(0, LONGEST)}
    />
  )
}

function OwnPaper({ id }: { id: number }) {
  const { data: paper } = usePaper(id)
  if (!paper) return <Reading />
  return <PaperFacts paper={paper} status={paper.status} notes={paper.notes} />
}

function InZotero({ itemKey }: { itemKey: string }) {
  const { data } = useZoteroItem(itemKey)
  if (!data) return <Reading />
  const { item, paper } = data
  return <PaperFacts paper={item} status={paper?.status} notes={paper?.notes} />
}

function Idea({ id }: { id: number }) {
  const { t } = useTranslation()
  const today = useToday()
  const { data: idea } = useIdea(id)
  const { data: notes } = useIdeaNotes(id)
  if (!idea || notes === undefined) return <Reading />
  return (
    <About
      title={idea.title}
      facts={[
        t(`ideas.status.${idea.status}`),
        idea.deadline &&
          t('linkCard.due', { date: dateInText(idea.deadline, today) }),
        idea.openTodos > 0 && t('linkCard.todos', { count: idea.openTodos }),
      ]}
      text={notes.slice(0, LONGEST)}
    />
  )
}

function Project({ id }: { id: number }) {
  const { t } = useTranslation()
  const today = useToday()
  const project = useProjects().data?.find(p => p.id === id)
  if (!project) return <Reading />
  const open = project.taskCount - project.doneCount
  return (
    <About
      title={project.name}
      facts={[
        project.deadline &&
          t('linkCard.due', { date: dateInText(project.deadline, today) }),
        t('linkCard.tasks', { count: open }),
      ]}
    />
  )
}
