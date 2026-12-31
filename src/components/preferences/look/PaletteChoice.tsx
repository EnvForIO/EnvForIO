/**
 * The palettes as cards, a row for light and one for dark, the one in use
 * first. Each is a small picture of the app: the open page in the sidebar, a
 * title, text, code and a button. `data-palette` gives a card all tokens of its own, and its class
 * makes it light or dark whatever the app is.
 */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckIcon } from '@/components/marks'
import { useLook } from '@/hooks/use-look'
import { useShownSide } from '@/hooks/use-shown-look'
import { PALETTES, type Side } from '@/lib/palette'
import './look.css'

function Piece() {
  return (
    <>
      <span className="look-side">
        <i />
        <i className="is-on" />
        <i />
      </span>
      <span className="look-block">
        <b />
        <u />
        <span className="look-code">
          <i style={{ background: 'var(--code-keyword)' }} />
          <i style={{ background: 'var(--code-function)' }} />
          <i style={{ background: 'var(--code-string)' }} />
        </span>
        <em />
      </span>
    </>
  )
}

function Cards({ side, isShown }: { side: Side; isShown: boolean }) {
  const { t } = useTranslation()
  const { palettes, choosePalette } = useLook()
  const palette = palettes[side]
  const id = useId()
  return (
    <div
      role="radiogroup"
      aria-labelledby={id}
      aria-describedby={isShown ? `${id}-now` : undefined}
      className="look-palettes"
    >
      <div className="look-head">
        <h4 id={id}>{t(`preferences.appearance.theme.${side}`)}</h4>
        {isShown && <span id={`${id}-now`}>{t('look.shownNow')}</span>}
      </div>
      {PALETTES[side].map(one => (
        <label key={one}>
          <input
            type="radio"
            className="sr-only"
            name={`palette-${side}`}
            value={one}
            checked={one === palette}
            onChange={() => choosePalette(side, one)}
            aria-label={t(`look.palette.${one}`)}
          />
          <span
            className={`look-piece ${side}`}
            data-palette={one}
            aria-hidden="true"
          >
            <Piece />
          </span>
          {one === palette && (
            <span className="look-chosen">
              <CheckIcon className="size-3.5" />
            </span>
          )}
          <span className="look-name">{t(`look.palette.${one}`)}</span>
        </label>
      ))}
    </div>
  )
}

export function PaletteChoice() {
  const shown = useShownSide()
  const sides: Side[] = shown === 'dark' ? ['dark', 'light'] : ['light', 'dark']
  return sides.map(side => (
    <Cards key={side} side={side} isShown={side === shown} />
  ))
}
