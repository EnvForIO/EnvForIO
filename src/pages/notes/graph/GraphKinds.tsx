/**
 * Below the graph: what the colours mean, and with a click what is shown.
 * Only the kinds there are. What is hidden stays here, to bring it back.
 */
import { useTranslation } from 'react-i18next'
import { EyeOffIcon } from 'lucide-react'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { useGraphStore } from './graph-store'
import { KindDot } from './KindDot'
import { isLoose, KINDS, type Kind, type Web } from './model'

function Toggle({
  label,
  count,
  isOn,
  dot,
  onClick,
}: {
  label: string
  count: number
  isOn: boolean
  dot: React.ReactNode
  onClick: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      aria-pressed={isOn}
      {...tip(t(isOn ? 'noteGraph.hide' : 'noteGraph.show'))}
      onClick={onClick}
      className={cn(
        'flex h-7 items-center gap-1.5 rounded-md px-2 text-xs hover:bg-accent',
        !isOn && 'text-muted-foreground line-through'
      )}
    >
      {isOn ? dot : <EyeOffIcon className="size-3 shrink-0" />}
      {label}
      <span className="text-muted-foreground tabular-nums">
        {t('noteGraph.count', { count })}
      </span>
    </button>
  )
}

export function GraphKinds({ web, isAll }: { web: Web; isAll: boolean }) {
  const { t } = useTranslation()
  const hidden = useGraphStore(state => state.hidden)
  const hidesLoose = useGraphStore(state => state.hidesLoose)
  const count = (kind: Kind) => web.things.filter(x => x.kind === kind).length
  const loose = web.things.filter(isLoose).length
  return (
    <div
      role="group"
      aria-label={t('noteGraph.kinds')}
      className="flex shrink-0 flex-wrap items-center gap-x-1 px-[calc(var(--page-pad)-0.5rem)] pt-1.5 pb-2.5"
    >
      {KINDS.filter(kind => count(kind) > 0).map(kind => {
        const isOn = !hidden.includes(kind)
        return (
          <Toggle
            key={kind}
            label={t(`noteGraph.kind.${kind}`)}
            count={count(kind)}
            isOn={isOn}
            dot={<KindDot kind={kind} />}
            onClick={() =>
              useGraphStore.setState({
                hidden: isOn
                  ? [...hidden, kind]
                  : hidden.filter(other => other !== kind),
              })
            }
          />
        )
      })}
      {isAll && loose > 0 && loose < web.things.length && (
        <Toggle
          label={t('noteGraph.loose')}
          count={loose}
          isOn={!hidesLoose}
          dot={null}
          onClick={() => useGraphStore.setState({ hidesLoose: !hidesLoose })}
        />
      )}
    </div>
  )
}
