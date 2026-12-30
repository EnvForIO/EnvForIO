/**
 * The request for free GPUs at one glance, above the free ones: what it
 * waits for, where and until when; then, for a day, what came of it.
 */
import { useTranslation } from 'react-i18next'
import { BellIcon, BellRingIcon } from 'lucide-react'
import { XIcon } from '@/components/marks'
import { useAskForCards, useEndCardRequest } from '@/api/card-request'
import { tip } from '@/lib/tip'
import type { CardRequest, FoundCards } from '@/lib/tauri-bindings'
import { targetId } from '../machine'
import type { MachineReading } from '../readings'
import { useMachineLabel } from '../useMachineLabel'
import { AskForCards } from './AskForCards'
import { inText, moment } from '@/lib/day-label'
import type { Card } from './facts'
import { QUIET_BUTTON } from './RunMarks'
import {
  freeAlready,
  isWaiting,
  numbers,
  serversOf,
  stillFree,
  wishText,
} from './wish'
import { inRow } from '@/i18n/words'

export const CARD_REQUEST_LINE = 'card-request'

interface Shown {
  readings: MachineReading[]
  cards: Card[]
}

function Line({
  icon: Icon,
  title,
  detail,
  children,
}: {
  icon: typeof BellIcon
  title: string
  detail: string
  children: React.ReactNode // the buttons
}) {
  return (
    <div
      id={CARD_REQUEST_LINE}
      className="flex flex-wrap items-start gap-x-3 py-1.5 text-sm"
    >
      <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
      <div role="status" className="min-w-48 flex-1">
        <p className="font-medium">{title}</p>
        <p className="text-xs text-[var(--m-muted)] tabular-nums">{detail}</p>
      </div>
      <div className="ms-auto -mt-1 -me-2 flex items-center">{children}</div>
    </div>
  )
}

function Waiting({ request, ...shown }: Shown & { request: CardRequest }) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const end = useEndCardRequest()
  const { wish } = request
  const machines = shown.readings.map(r => r.target)
  const asked = new Set(serversOf(wish, machines).map(targetId))
  const silent = shown.readings.filter(
    r => asked.has(targetId(r.target)) && r.state === 'unreachable'
  )
  // Free below, and yet still waiting: say why.
  const fresh = freeAlready(wish, machines, shown.cards)
  const detail = fresh
    ? t('monitor.ask.fresh', {
        gpus: numbers(fresh.cards),
        machine: label(fresh.server),
      })
    : [
        t('monitor.ask.until', {
          where:
            wish.servers.length === 0
              ? t('monitor.ask.anyServer')
              : inRow(...wish.servers.map(label)),
          at: inText(moment(request.until)),
        }),
        silent.length > 0 &&
          t('monitor.ask.silent', {
            count: silent.length,
            machines: inRow(...silent.map(r => label(r.target))),
          }),
      ]
        .filter(Boolean)
        .join(' ')

  return (
    <Line
      icon={BellIcon}
      title={t('monitor.ask.waiting', { cards: wishText(wish, t) })}
      detail={detail}
    >
      <AskForCards {...shown} wish={wish}>
        <button type="button" className={QUIET_BUTTON}>
          {t('monitor.ask.change')}
        </button>
      </AskForCards>
      <button
        type="button"
        className={QUIET_BUTTON}
        disabled={end.isPending}
        onClick={() => end.mutate()}
      >
        {t('monitor.ask.cancel')}
      </button>
    </Line>
  )
}

function PutAway() {
  const { t } = useTranslation()
  const end = useEndCardRequest()
  return (
    <button
      type="button"
      aria-label={t('monitor.ask.putAway')}
      {...tip(t('monitor.ask.putAway'))}
      className={QUIET_BUTTON}
      disabled={end.isPending}
      onClick={() => end.mutate()}
    >
      <XIcon className="size-3.5" />
    </button>
  )
}

function Found({
  request,
  found,
  cards,
}: {
  request: CardRequest
  found: FoundCards
  cards: Card[]
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const ask = useAskForCards()
  const now = stillFree(found, cards)
  const about = {
    count: found.cards.length,
    machine: label(found.server),
    gpus: numbers(found.cards),
    at: inText(moment(found.at)),
  }
  return (
    <Line
      icon={BellRingIcon}
      title={t(
        now === 'free' ? 'monitor.ask.areFree' : 'monitor.ask.wereFree',
        about
      )}
      detail={
        now === 'taken'
          ? t('monitor.ask.taken')
          : t('monitor.ask.outlined', about)
      }
    >
      {now === 'taken' && (
        <button
          type="button"
          className={QUIET_BUTTON}
          disabled={ask.isPending}
          onClick={() => ask.mutate({ wish: request.wish, already: null })}
        >
          {t('monitor.ask.again')}
        </button>
      )}
      <PutAway />
    </Line>
  )
}

function Expired({ request }: { request: CardRequest }) {
  const { t } = useTranslation()
  const ask = useAskForCards()
  return (
    <Line
      icon={BellIcon}
      title={t('monitor.ask.expired')}
      // Not "were never free": this PC may have been off for hours.
      detail={t('monitor.ask.expiredDetail', {
        cards: wishText(request.wish, t),
      })}
    >
      <button
        type="button"
        className={QUIET_BUTTON}
        disabled={ask.isPending}
        onClick={() => ask.mutate({ wish: request.wish, already: null })}
      >
        {t('monitor.ask.again')}
      </button>
      <PutAway />
    </Line>
  )
}

export function CardRequestLine({
  request,
  ...shown
}: Shown & { request: CardRequest }) {
  if (isWaiting(request)) return <Waiting request={request} {...shown} />
  if (request.found)
    return <Found request={request} found={request.found} cards={shown.cards} />
  return <Expired request={request} />
}
