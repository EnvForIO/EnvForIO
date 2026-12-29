/**
 * The Submissions tab of the Todo Duo card: how many papers there are, and up
 * to five of them with what is next. A click on one leaves mini mode and
 * opens its page. "Choose papers" turns the card into `ChoosePapers`.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSubmissions } from '@/api/submissions'
import { Tips } from '@/components/ui/tips'
import { useNow } from '@/hooks/useNow'
import { commands, type Submission } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { kindsText } from '@/pages/submissions/list/kinds-text'
import { tally } from '@/pages/submissions/list/tally'
import { isYourTurn, roleText } from '@/pages/submissions/words'
import { ChoosePapers } from './ChoosePapers'
import { LINK, linesOf } from './lines'
import { Dots, PaperLines } from './PaperItem'
import { useCardPapers } from './papers-store'
import { onCard } from './pick'
import { nextInTip, shortNext } from './short-next'

const open = (id: number | null) => void commands.openSubmission(id)

export function CardPapers({ today }: { today: string }) {
  const { data: all, isError } = useSubmissions()
  const { t } = useTranslation()
  const now = useNow()
  const picked = useCardPapers(state => state.picked)
  const [isChoosing, setIsChoosing] = useState(false)
  const [hasChosen, setHasChosen] = useState(false) // the focus comes back
  if (!all)
    return isError ? (
      <Nothing
        text={t('submissions.list.notRead')}
        button={t('duo.papers.openPage')}
      />
    ) : null

  const counting = all.filter(s => s.counts)
  if (counting.length === 0)
    return (
      <Nothing
        text={t(
          all.length === 0 ? 'submissions.list.empty' : 'duo.papers.noneOut'
        )}
        button={t('duo.papers.openPage')}
      />
    )

  const { papers, isAutomatic } = onCard(all, picked, today, now)
  if (isChoosing)
    return (
      <>
        <ChoosePapers
          papers={counting}
          shown={papers}
          isAutomatic={isAutomatic}
          today={today}
          onDone={() => {
            setIsChoosing(false)
            setHasChosen(true)
          }}
        />
        <Tips />
      </>
    )

  const { figures, ...kinds } = tally(all, 'papers', null, today)
  const more = all.filter(s => !papers.includes(s) && isYourTurn(s, today))
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-2 pb-1.5">
        <div className="flex flex-wrap items-baseline gap-x-3">
          {(['papers', 'inReview', 'accepted'] as const).map(one => (
            <span
              key={one}
              className="text-xs whitespace-nowrap text-muted-foreground"
            >
              <span
                className={cn(
                  'text-[1.3125rem]/7 font-semibold tabular-nums',
                  one === 'accepted' && figures[one] > 0
                    ? 'text-finished'
                    : 'text-foreground'
                )}
              >
                {figures[one]}
              </span>{' '}
              {t(`submissions.list.figure.${one}`, { count: figures[one] })}
            </span>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{kindsText(kinds, t)}</p>
      </div>
      <div className="@container min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        {papers.map(s => (
          <PaperRow key={s.id} submission={s} today={today} now={now} />
        ))}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 px-2 pt-2">
        {more.length > 0 ? (
          <button type="button" onClick={() => open(null)} className={LINK}>
            {t('duo.papers.moreNeed', { count: more.length })}
          </button>
        ) : (
          <span className="text-xs whitespace-nowrap text-muted-foreground">
            {t('duo.papers.shown', { n: papers.length, of: counting.length })}
          </span>
        )}
        <span className="ms-auto flex gap-3">
          <button
            type="button"
            autoFocus={hasChosen}
            onClick={() => setIsChoosing(true)}
            className={LINK}
          >
            {t('duo.papers.choose')}
          </button>
          <button type="button" onClick={() => open(null)} className={LINK}>
            {t('duo.papers.all', { n: counting.length })}
          </button>
        </span>
      </div>
      {/* Only here: the other tabs are as they were. */}
      <Tips />
    </div>
  )
}

function PaperRow({
  submission: s,
  today,
  now,
}: {
  submission: Submission
  today: string
  now: number
}) {
  const { t } = useTranslation()
  const hidesTitles = useCardPapers(state => state.hidesTitles)
  const showsScores = useCardPapers(state => state.showsScores)
  const { first, second } = linesOf(s, today, hidesTitles, t)
  return (
    <button
      type="button"
      {...tip(
        [first, second, roleText(s, t), nextInTip(s, today, t, now)]
          .filter(Boolean)
          .join('\n')
      )}
      onClick={() => open(s.id)}
      className="flex w-full items-start gap-2 rounded-lg px-2 py-1 text-start hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <Dots submission={s} />
      <PaperLines
        submission={s}
        today={today}
        hidesTitles={hidesTitles}
        next={shortNext(s, today, t, now)}
        showsScores={showsScores}
      />
    </button>
  )
}

function Nothing({ text, button }: { text: string; button: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="text-balance text-muted-foreground">{text}</p>
      <button
        type="button"
        onClick={() => open(null)}
        className="h-8 rounded-md bg-primary px-3 font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {button}
      </button>
    </div>
  )
}
