/**
 * What the reviewers gave: the average with its maximum, each score with the
 * one before it, and the overall score some venues give beside them. A click
 * on a number changes it. For a journal, how many reviews are in.
 */
import { inRow } from '@/i18n/words'
import { useTranslation } from 'react-i18next'
import type { Review, Submission } from '@/lib/tauri-bindings'
import { isMeta, type SaveFact } from '@/api/submission-edits'
import { cn } from '@/lib/utils'
import { AddReviewer } from './AddReviewer'
import { DecisionFact } from './DecisionFact'
import { overallOf } from './overall'
import type { Round } from './rounds'
import { isAbove, NONE, oneDecimal } from './numbers'
import { NumbersFact } from './NumbersFact'

const BIG = 'type-section'

export function Scores({
  submission: s,
  reviews,
  onSave,
  onScore,
  earlier,
  onDecide,
}: {
  submission: Submission
  reviews: Review[] // of the last round
  onSave: SaveFact
  onScore: (review: number, score: number | null) => void
  earlier: Round[] // those before the last, the last first
  onDecide: () => void // "What does it say now?"
}) {
  const { t } = useTranslation()
  const [meta] = reviews.filter(isMeta)
  const reviewers = reviews.filter(r => !isMeta(r))
  // An area chair's score is the overall one, unless that was noted itself.
  const isOfMeta = s.overall === null && meta?.score != null
  const overall = overallOf(s, reviews)
  const highest = reviewers.map(r => r.score).filter(n => n !== null)
  const above = (n: number | null, max: number | null) =>
    isAbove(n, max) ? t('submissions.paper.aboveMax', { max }) : null
  const isJournal = s.kind === 'Journal'
  // An empty value that can be set says so, quieter than one that is there.
  const add = (
    <span className="text-ui leading-6 text-muted-foreground [button:focus-visible_&]:text-primary [button:hover_&]:text-primary">
      {t('submissions.paper.addNumber')}
    </span>
  )
  const outOf = (max: number | null) => (
    <span className="text-xs font-normal text-muted-foreground">
      {max === null
        ? t('submissions.paper.addMax')
        : t('submissions.paper.outOf', { max })}
    </span>
  )

  return (
    <div className="@container flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 @min-[28rem]:grid-cols-3">
        <Figure label={t('submissions.paper.average')}>
          {s.average !== null && (
            <span className={BIG}>{oneDecimal(s.average)}</span>
          )}
          {s.average === null && (
            <span className="text-muted-foreground">{NONE}</span>
          )}
          {s.average !== null && (
            <NumbersFact
              label={t('submissions.paper.changeMax')}
              fields={[
                { label: t('submissions.paper.max'), value: s.scoreMax },
              ]}
              check={([max = null]) =>
                above(Math.max(...highest), max) &&
                t('submissions.paper.belowScore', {
                  score: Math.max(...highest),
                })
              }
              onSave={([scoreMax = null]) => void onSave({ scoreMax })}
            >
              {outOf(s.scoreMax)}
            </NumbersFact>
          )}
        </Figure>
        <Figure
          label={t('submissions.paper.eachReviewer')}
          className="col-span-2"
          gap="gap-3"
        >
          {reviewers.map(review => (
            <Score
              key={review.id}
              review={review}
              max={s.scoreMax}
              isBig
              onScore={onScore}
            />
          ))}
          <AddReviewer submission={s} count={reviewers.length}>
            {add}
          </AddReviewer>
        </Figure>
        <Figure label={t('submissions.paper.overall')}>
          <NumbersFact
            label={t('submissions.paper.changeOverall')}
            hint={t('submissions.paper.overallHint')}
            fields={[
              { label: t('submissions.paper.score'), value: overall.score },
              { label: t('submissions.paper.max'), value: overall.max },
            ]}
            check={([score = null, max = null]) => above(score, max)}
            onSave={([score = null, max = null]) => {
              if (isOfMeta && meta && max === overall.max)
                onScore(meta.id, score)
              else void onSave({ overall: [score, max] })
            }}
          >
            {overall.score === null ? (
              add
            ) : (
              <span className={BIG}>{overall.score}</span>
            )}{' '}
            {overall.score !== null && outOf(overall.max)}
          </NumbersFact>
        </Figure>
        <Figure label={t('submissions.paper.decision')}>
          <DecisionFact submission={s} onSave={onSave} onDecide={onDecide}>
            {add}
          </DecisionFact>
        </Figure>
        {(isJournal || s.reviewsIn !== null) && (
          <Figure label={t('submissions.paper.reviewsIn')}>
            <NumbersFact
              label={t('submissions.paper.changeCount')}
              isCount
              fields={[
                { label: t('submissions.paper.in'), value: s.reviewsIn },
                { label: t('submissions.paper.of'), value: s.reviewsOf },
              ]}
              check={([count = null, of = null]) => above(count, of)}
              onSave={([count = null, of = null]) =>
                void onSave({ reviewCount: [count, of] })
              }
            >
              {s.reviewsIn === null ? (
                add
              ) : (
                <span className={BIG}>{s.reviewsIn}</span>
              )}{' '}
              {s.reviewsOf !== null && outOf(s.reviewsOf)}
            </NumbersFact>
          </Figure>
        )}
      </div>
      {earlier.map(round => (
        <EarlierScores key={round.round} round={round} max={s.scoreMax} />
      ))}
    </div>
  )
}

/** "First round: average 4.3 of 10, 3 (Weak reject), 5, 5" */
function EarlierScores({ round, max }: { round: Round; max: number | null }) {
  const { t } = useTranslation()
  const given = round.reviews.filter(
    r => !isMeta(r) && (r.score !== null || r.recommendation !== '')
  )
  if (given.length === 0) return null
  const scores = given.flatMap(r => r.score ?? [])
  const average =
    scores.length === 0
      ? null
      : oneDecimal(scores.reduce((a, b) => a + b, 0) / scores.length)
  const each = given.map(({ score, recommendation }) =>
    score === null
      ? recommendation
      : recommendation === ''
        ? String(score)
        : `${score} (${recommendation})`
  )
  return (
    <p className="text-xs text-muted-foreground tabular-nums">
      {t('submissions.paper.roundScores', {
        round:
          round.round === 0
            ? t('submissions.paper.firstRound')
            : t('submissions.paper.roundIs', { round: round.round }),
        scores: inRow(
          average !== null &&
            (max === null
              ? t('submissions.paper.averageIs', { average })
              : t('submissions.paper.averageIsOf', { average, max })),
          ...each
        ),
      })}
    </p>
  )
}

function Figure({
  label,
  gap = 'gap-1.5',
  className,
  children,
}: {
  label: string
  className?: string
  gap?: string
  children: React.ReactNode
}) {
  return (
    <div role="group" aria-label={label} className={cn('min-w-0', className)}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`flex flex-wrap items-baseline ${gap}`}>{children}</div>
    </div>
  )
}

/** One reviewer's score, "5 was 4". */
export function Score({
  review,
  max,
  isBig = false,
  onScore,
}: {
  review: Review
  max: number | null
  isBig?: boolean
  onScore: (review: number, score: number | null) => void
}) {
  const { t } = useTranslation()
  const { reviewer, score, scoreBefore, recommendation } = review
  return (
    <span className="whitespace-nowrap">
      <NumbersFact
        label={t('submissions.paper.changeScore', { reviewer })}
        hint={reviewer}
        fields={[
          {
            label:
              max === null
                ? t('submissions.paper.score')
                : t('submissions.paper.scoreOutOf', { max }),
            value: score,
          },
        ]}
        check={([to = null]) =>
          isAbove(to, max) ? t('submissions.paper.aboveMax', { max }) : null
        }
        onSave={([to = null]) => onScore(review.id, to)}
      >
        <span
          className={
            isBig
              ? BIG
              : score === null
                ? 'text-xs text-muted-foreground'
                : 'font-medium'
          }
        >
          {score ??
            (isBig
              ? recommendation === ''
                ? NONE
                : ''
              : t('submissions.review.addScore'))}
        </span>
      </NumbersFact>
      {scoreBefore !== null && (
        <span className="ms-1 text-xs text-muted-foreground tabular-nums">
          {t('submissions.paper.was', { score: scoreBefore })}
        </span>
      )}
      {isBig && recommendation !== '' && (
        <span className="ms-1 text-xs text-muted-foreground">
          {recommendation}
        </span>
      )}
    </span>
  )
}
