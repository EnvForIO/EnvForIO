/**
 * The palettes as cards, each with a small piece of the app in its colours: a
 * note with a mark, a link, code and a diagram. `data-palette` gives a card
 * all tokens of its own, light or dark as the app is.
 */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckIcon } from '@/components/marks'
import { useLook } from '@/hooks/use-look'
import { PALETTES } from '@/lib/palette'
import './look.css'

function Piece() {
  const { t } = useTranslation()
  return (
    <>
      <span className="look-side">
        <i />
        <i className="is-on" />
        <i />
        <i />
      </span>
      <span className="look-block">
        <b>{t('look.preview.title')}</b>
        <span className="look-line">
          {t('look.preview.before')} <mark>{t('look.preview.marked')}</mark>{' '}
          {t('look.preview.after')} <span className="look-link">(Rivera)</span>
        </span>
        <code>
          <span style={{ color: 'var(--code-keyword)' }}>def</span>{' '}
          <span style={{ color: 'var(--code-function)' }}>keep</span>(n=
          <span style={{ color: 'var(--code-number)' }}>8</span>):{' '}
          <span style={{ color: 'var(--code-string)' }}>&quot;ok&quot;</span>
        </code>
        <span className="look-boxes">
          <span>{t('look.preview.box1')}</span>
          <u />
          <span>{t('look.preview.box2')}</span>
          <u />
          <span>{t('look.preview.box3')}</span>
        </span>
      </span>
    </>
  )
}

export function PaletteChoice() {
  const { t } = useTranslation()
  const { palette, choosePalette } = useLook()
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-label={t('look.colors')}
      className="look-palettes"
    >
      {PALETTES.map(one => (
        <label key={one}>
          <input
            type="radio"
            className="sr-only"
            name={name}
            value={one}
            checked={one === palette}
            onChange={() => choosePalette(one)}
            aria-label={t(`look.palette.${one}`)}
          />
          <span className="look-piece" data-palette={one} aria-hidden="true">
            <Piece />
          </span>
          <span className="look-name">
            {t(`look.palette.${one}`)}
            {one === palette && <CheckIcon className="ms-auto size-4" />}
          </span>
        </label>
      ))}
    </div>
  )
}
