/** Two versions as lines of the file, what is unchanged folded away. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LineRow } from '@/lib/tauri-bindings'
import { folded } from './folded'

const MOST = 2000 // lines drawn at once; a large note can be all new

function Line({ row }: { row: LineRow }) {
  const { t } = useTranslation()
  const sign = row.how === 'Added' ? '+' : row.how === 'Removed' ? '−' : ''
  return (
    <div className="history-line" data-how={row.how}>
      <span aria-hidden="true">{sign}</span>
      <span>
        {row.how !== 'Same' && (
          <span className="sr-only">{t(`noteHistory.line${row.how}`)} </span>
        )}
        {row.pieces.map((piece, i) => {
          if (piece.how === 'Same') return piece.text
          const Mark = piece.how === 'Added' ? 'ins' : 'del'
          return <Mark key={i}>{piece.text}</Mark>
        })}
      </span>
    </div>
  )
}

export function LineDiff({ rows }: { rows: readonly LineRow[] }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<readonly number[]>([])
  const [most, setMost] = useState(MOST)
  const shown = rows.slice(0, most)
  return (
    <div className="history-lines">
      {folded(shown).map(({ type, at, rows }) =>
        type === 'folded' && !open.includes(at) ? (
          <button key={at} type="button" onClick={() => setOpen([...open, at])}>
            {t('noteHistory.unfold', { count: rows.length })}
          </button>
        ) : (
          rows.map((row, i) => <Line key={at + i} row={row} />)
        )
      )}
      {rows.length > most && (
        <button type="button" onClick={() => setMost(most + MOST)}>
          {t('noteHistory.moreLines')}
        </button>
      )}
    </div>
  )
}
