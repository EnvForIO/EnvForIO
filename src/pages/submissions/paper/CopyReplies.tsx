/**
 * "Copy replies": all of them, or those to one reviewer, as most sites have
 * a box for each. Beside each is how many characters it has, for venues that
 * set a limit.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyIcon } from 'lucide-react'
import { CheckIcon } from '@/components/marks'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { COPIED_FOR } from '@/lib/copy'
import type { ReviewPoint, Reviews } from '@/lib/tauri-bindings'
import {
  allToMarkdown,
  hasReply,
  replyGroups,
  toMarkdown,
  type ReplyGroup,
} from './replies'
import { copyBoth, toHtml } from './rich-copy'
import type { Round } from './rounds'
import { together } from '@/i18n/words'

const ALL = 'all'

export function CopyReplies({ round, all }: { round: Round; all: Reviews }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState<string | null>(null)
  const groups = replyGroups(round.reviews, round.points, all.points, t)

  useEffect(() => {
    if (copied === null) return
    const timer = setTimeout(() => setCopied(null), COPIED_FOR)
    return () => clearTimeout(timer)
  }, [copied])

  // What an earlier venue's reviewers wrote is not for these.
  const present = groups.filter(g => g.review !== 'earlier')
  const isOpen = (p: ReviewPoint) =>
    p.state !== 'WontDo' && !hasReply(p, all.points)
  const without = round.points.filter(isOpen).length

  const row = (name: string, label: string, some: ReplyGroup[]) => {
    const isAll = name === ALL
    const text = isAll ? allToMarkdown(some) : some.map(toMarkdown).join('')
    return (
      <button
        key={name}
        type="button"
        onClick={() =>
          void copyBoth(text, toHtml(some, isAll)).then(
            done => done && setCopied(name)
          )
        }
        className="flex min-h-9 items-center gap-3 rounded-md px-2 text-start text-ui hover:bg-accent"
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {copied === name
            ? t('copy.done')
            : t('submissions.review.characters', { count: text.length })}
        </span>
        {copied === name ? (
          <CheckIcon className="size-3.5 shrink-0" />
        ) : (
          <CopyIcon className="size-3.5 shrink-0 text-muted-foreground" />
        )}
      </button>
    )
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="ghost">
          <CopyIcon />
          {t('submissions.review.copy')}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-84 flex-col p-2">
        {present.length > 1 &&
          row(ALL, t('submissions.review.copyAll'), present)}
        {groups.map(g =>
          row(
            String(g.review),
            typeof g.review !== 'number'
              ? g.reviewer
              : t('submissions.review.copyTo', { reviewer: g.reviewer }),
            [g]
          )
        )}
        <p className="px-2 pt-2 pb-1 text-xs text-muted-foreground">
          {groups.length === 0
            ? t('submissions.review.noReplies')
            : together(
                t('submissions.review.copyHint'),
                without > 0 &&
                  t('submissions.review.without', { count: without })
              )}
        </p>
        <span role="status" className="sr-only">
          {copied !== null && t('copy.done')}
        </span>
      </PopoverContent>
    </Popover>
  )
}
