/**
 * Picks one of the colours for a project or a calendar. Native radio
 * buttons, so the arrow keys move between them.
 */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { USER_COLORS } from '@/lib/user-colors'
import { tip } from '@/lib/tip'

export function ColorPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (color: string) => void
}) {
  const { t } = useTranslation()
  const group = useId()
  return (
    <div
      role="radiogroup"
      aria-label={t('colors.label')}
      className="flex items-center gap-1"
    >
      {USER_COLORS.map(({ name, color }) => (
        <label
          key={name}
          {...tip(t(`colors.${name}`))}
          className="grid size-7 place-items-center rounded-full border-2 border-transparent hover:bg-accent has-[:checked]:border-foreground has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
        >
          <input
            type="radio"
            name={group}
            checked={color === value}
            onChange={() => onChange(color)}
            aria-label={t(`colors.${name}`)}
            className="sr-only"
          />
          <span className="size-4 rounded-full" style={{ background: color }} />
        </label>
      ))}
    </div>
  )
}
