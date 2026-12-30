/**
 * A run, a paper or an idea beside the note that links to it: what one wants
 * to know of it while writing, only to read. Its page is one click away.
 */
import { inRow } from '@/i18n/words'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useIdea, useIdeaNotes } from '@/api/ideas'
import { useIdeaJobs, useRun, useRunMentions } from '@/api/jobs'
import { useLinkingNotes } from '@/api/notes'
import { useIdeaPapers, usePaper, usePaperIdeas } from '@/api/papers'
import { useToday } from '@/api/tasks'
import { ranText } from '@/components/monitor/jobs/ended'
import { OUTCOME_COLOR } from '@/components/monitor/jobs/outcome'
import { runTitle } from '@/components/monitor/jobs/run-title'
import { codeText } from '@/components/monitor/jobs/run-code'
import { useMachineLabel } from '@/components/monitor/useMachineLabel'
import { NotePeek } from '@/components/note-editor'
import { Button } from '@/components/ui/button'
import { moment } from '@/lib/day-label'
import type { JobRecord, Outcome } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { dateInText } from '@/pages/tasks/dates'
import { nameOfThing } from '@/store/note-row'
import { openPageOf } from '../follow-link'
import { LinkingNotes, LinkingRow } from '../LinkingNotes'
import { openFrom } from './open-in-row'
import { PanelHead } from './PanelHead'
import { KIND_ICON } from './kind-icon'
import type { Card } from './use-card-title'

const LONGEST = 1200 // characters of the user's notes on a paper or an idea

export function ThingPanel({
  card,
  title,
  next,
  onReady,
  onClose,
}: {
  card: Card
  title: string | null
  /** What is open from this one. */
  next: string | undefined
  onReady: () => void
  onClose: (() => void) | undefined
}) {
  const { t } = useTranslation()
  const [isScrolled, setIsScrolled] = useState(false)
  const isThere = title !== null
  useEffect(() => {
    if (isThere) onReady()
    // Only once: what it does is the same each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isThere])
  const Icon = KIND_ICON[card.kind]
  return (
    <>
      <PanelHead name={title ?? ''} isScrolled={isScrolled} onClose={onClose}>
        <p className="flex min-w-0 items-center gap-1.5 ps-(--page-pad) pt-5 pb-1 text-xs text-muted-foreground">
          <Icon className="size-4 shrink-0" />
          {t(`notes.row.kind.${card.kind}`)}
        </p>
      </PanelHead>
      <div
        tabIndex={-1}
        data-scroll
        onScroll={e => setIsScrolled(e.currentTarget.scrollTop > 0)}
        className="min-h-0 flex-1 overflow-y-auto px-(--page-pad) pt-1 pb-12 outline-none [scrollbar-width:thin]"
      >
        <div className="thing-card text-ui">
          <h2 className="type-item">{title}</h2>
          {card.kind === 'run' && <Run card={card} next={next} />}
          {card.kind === 'paper' && <PaperCard card={card} next={next} />}
          {card.kind === 'idea' && <Idea card={card} next={next} />}
          <div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => openPageOf(card)}
            >
              {t(`notes.row.openPage.${card.kind}`)}
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}

interface Props {
  card: Card
  next: string | undefined
}

// ---------------------------------------------------------------------------
// Parts

function Part({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section>
      <h3>{title}</h3>
      {children}
    </section>
  )
}

/** Only what there is something to say of. */
function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  const said = rows.filter(([, value]) => value)
  if (said.length === 0) return null
  return (
    <dl>
      {said.map(([name, value]) => (
        <div key={name} className="contents">
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function ThingRow({
  from,
  thing,
  title,
  isOpen,
  end,
}: {
  from: Card
  thing: Card
  title: string
  isOpen: boolean
  end?: React.ReactNode
}) {
  const Icon = KIND_ICON[thing.kind]
  return (
    <button
      type="button"
      onClick={e => openFrom(from, thing, e)}
      className={cn(
        '-mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 py-1.5 text-start hover:bg-accent focus-visible:-outline-offset-2!',
        isOpen && 'bg-selected text-selected-text hover:bg-selected'
      )}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="line-clamp-2 min-w-0 flex-1">{title}</span>
      {end}
    </button>
  )
}

function OutcomeWord({ outcome }: { outcome: Outcome }) {
  const { t } = useTranslation()
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs">
      <span
        className="size-2 rounded-full"
        style={{ background: OUTCOME_COLOR[outcome] }}
      />
      {t(`monitor.runs.outcome.${outcome}`)}
    </span>
  )
}

function Linking({ card, next }: Props) {
  const { t } = useTranslation()
  const type = ({ run: 'Run', paper: 'Paper', idea: 'Idea' } as const)[
    card.kind
  ]
  const { data: notes = [] } = useLinkingNotes({ type, id: card.id })
  if (notes.length === 0) return null
  return (
    <Part title={t('notes.linkedFrom')}>
      <div className="-mx-2">
        <LinkingNotes notes={notes} from={card} next={next} />
      </div>
    </Part>
  )
}

// ---------------------------------------------------------------------------
// The three kinds

function Run({ card, next }: Props) {
  const { data: run, error } = useRun(card.id)
  if (error) return <Gone />
  return run ? <RunFacts run={run} card={card} next={next} /> : null
}

function RunFacts({ run, card, next }: Props & { run: JobRecord }) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const { data: mentions = [] } = useRunMentions(run.id)
  const { outcome, result, idea, code } = run
  const isAnswered = outcome !== null || result !== ''
  const ideaCard = idea && ({ kind: 'idea', id: idea.id } as const)
  return (
    <>
      <Part title={t('notes.row.showed')}>
        {outcome && (
          <p className="mb-0.5 font-semibold">
            <OutcomeWord outcome={outcome} />
          </p>
        )}
        <p
          className={cn(
            'whitespace-pre-line',
            !isAnswered && 'text-muted-foreground'
          )}
        >
          {isAnswered ? result : t('monitor.runs.unanswered')}
        </p>
      </Part>
      <Facts
        rows={[
          // Commit, branch and how many files had changed. What the commit
          // says is the user's own business with Git, and not shown.
          [t('monitor.code.commit'), code && codeText(code, run.startedAt, t)],
          [t('notes.row.script'), run.name],
          [t('notes.row.machine'), label(run.target)],
          [t('notes.row.started'), moment(run.startedAt)],
          [t('notes.row.length'), ranText(run, t)],
        ]}
      />
      {idea && ideaCard && (
        <Part title={t('notes.row.forIdea')}>
          <ThingRow
            from={card}
            thing={ideaCard}
            title={idea.title}
            isOpen={next === nameOfThing(ideaCard)}
          />
        </Part>
      )}
      <Linking card={card} next={next} />
      {mentions.length > 0 && (
        <div className="-mx-2 -mt-4">
          {mentions.map(({ place, id, title, sentences }) => (
            <LinkingRow
              key={`${place} ${id}`}
              title={title}
              hint={t(`monitor.runs.mention${place}`)}
              sentences={sentences}
              onOpen={e =>
                place !== 'Task' &&
                openFrom(
                  card,
                  { kind: place === 'Idea' ? 'idea' : 'paper', id },
                  e
                )
              }
            />
          ))}
        </div>
      )}
    </>
  )
}

function PaperCard({ card, next }: Props) {
  const { t } = useTranslation()
  const { data: paper, error } = usePaper(card.id)
  const { data: ideas = [] } = usePaperIdeas(card.id)
  if (error) return <Gone />
  if (!paper) return null
  const { authors, venue, year, status, notes, summary } = paper
  return (
    <>
      <p className="-mt-3">
        {authors.join(', ')}
        <span className="block text-muted-foreground">
          {inRow(venue, year)}
        </span>
      </p>
      <Facts
        rows={[
          [t('papers.statusLabel'), status && t(`papers.status.${status}`)],
        ]}
      />
      <Notes title={t('papers.notes')} text={notes} />
      {summary && (
        <Part title={t('papers.abstract')}>
          <p className="whitespace-pre-line">{summary}</p>
        </Part>
      )}
      {ideas.length > 0 && (
        <Part title={t('papers.usedIn')}>
          {ideas.map(({ ideaId: id, title }) => (
            <ThingRow
              key={id}
              from={card}
              thing={{ kind: 'idea', id }}
              title={title}
              isOpen={next === `idea:${id}`}
            />
          ))}
        </Part>
      )}
      <Linking card={card} next={next} />
    </>
  )
}

function Idea({ card, next }: Props) {
  const { t } = useTranslation()
  const today = useToday()
  const { data: idea, error } = useIdea(card.id)
  const { data: notes = '' } = useIdeaNotes(card.id)
  const { data: runs = [] } = useIdeaJobs(card.id)
  const { data: papers = [] } = useIdeaPapers(card.id)
  if (error) return <Gone />
  if (!idea) return null
  return (
    <>
      {idea.description && (
        <p className="whitespace-pre-line">{idea.description}</p>
      )}
      <Facts
        rows={[
          [t('ideas.statusLabel'), t(`ideas.status.${idea.status}`)],
          [t('papers.venue'), idea.venue],
          [
            t('notes.row.due'),
            idea.deadline && dateInText(idea.deadline, today),
          ],
        ]}
      />
      <Notes title={t('ideas.section.notes')} text={notes} />
      {runs.length > 0 && (
        <Part title={t('notes.row.runs')}>
          {runs.map(run => (
            <ThingRow
              key={run.id}
              from={card}
              thing={{ kind: 'run', id: run.id }}
              title={runTitle(run, t)}
              isOpen={next === `run:${run.id}`}
              end={run.outcome && <OutcomeWord outcome={run.outcome} />}
            />
          ))}
        </Part>
      )}
      {papers.length > 0 && (
        <Part title={t('ideas.section.papers')}>
          {papers.map(({ paper }) => (
            <ThingRow
              key={paper.id}
              from={card}
              thing={{ kind: 'paper', id: paper.id }}
              title={paper.title}
              isOpen={next === `paper:${paper.id}`}
            />
          ))}
        </Part>
      )}
      <Linking card={card} next={next} />
    </>
  )
}

function Notes({ title, text }: { title: string; text: string }) {
  if (text.trim() === '') return null
  return (
    <Part title={title}>
      <NotePeek text={text.slice(0, LONGEST)} />
    </Part>
  )
}

function Gone() {
  const { t } = useTranslation()
  return <p className="text-muted-foreground">{t('notes.linkGone')}</p>
}
