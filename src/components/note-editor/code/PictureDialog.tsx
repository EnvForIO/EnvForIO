/**
 * A code block as a picture, to copy or to save. The preview is the picture
 * itself, only shown smaller.
 */
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import type { EditorView } from '@codemirror/view'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { savePicture } from '@/api/export'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Switch } from '@/components/ui/switch'
import i18n from '@/i18n/config'
import { COPIED_FOR, putPicture } from '@/lib/copy'
import { type Choices, lastChoices, rememberChoice } from './choices'
import type { Code } from './coloured'
import { draw, measureIn, pngOf } from './draw'
import { layOut, MOST_ROWS } from './layout'
import { readLook } from './look'
import { closePicture, useCodePicture } from './open'

/** For the code blocks of one note. */
export function PictureDialog({ view }: { view: EditorView }) {
  const { t } = useTranslation()
  const asked = useCodePicture(state => state.asked)
  if (asked?.view !== view) return null
  return (
    <Dialog open onOpenChange={open => !open && closePicture()}>
      <DialogContent
        aria-describedby={undefined}
        className="sm:max-w-[46rem]"
        // Not the title: its placeholder would be gone at once.
        onOpenAutoFocus={event => event.preventDefault()}
        // The menu it may have been opened from is gone.
        onCloseAutoFocus={event => {
          event.preventDefault()
          view.focus()
        }}
        // A message of the app lies over the dialog, not beside it.
        onInteractOutside={event => {
          const at = event.detail.originalEvent.target as Element | null
          if (at?.closest('[data-sonner-toaster]')) event.preventDefault()
        }}
        // The notes around have keys of their own.
        onKeyDown={event => event.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle>{t('code.picture.title')}</DialogTitle>
        </DialogHeader>
        <Picture code={asked.code} />
      </DialogContent>
    </Dialog>
  )
}

function start(choices: Choices) {
  const look = readLook(choices.isDark)
  return { choices, look, measure: measureIn(look) }
}

async function saveAs(canvas: HTMLCanvasElement, name: string) {
  const path = await savePicture(await pngOf(canvas), name)
  if (path === null) return
  const file = path.split(/[\\/]/).at(-1)
  toast.success(i18n.t('code.picture.saved', { file }))
  closePicture()
}

/** What went wrong, or null. */
async function failure(work: Promise<void>): Promise<string | null> {
  try {
    await work
    return null
  } catch (error) {
    return errorText(error)
  }
}

function Picture({ code: { lines, selected } }: { code: Code }) {
  const { t } = useTranslation()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [{ choices, look, measure }, setStyle] = useState(() =>
    start(lastChoices())
  )
  const [title, setTitle] = useState('')
  const [isAll, setIsAll] = useState(selected === null)
  const [isCopied, setIsCopied] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const part = isAll || !selected ? null : selected
  const shown = useMemo(
    () => (part ? lines.slice(part.first, part.last + 1) : lines),
    [part, lines]
  )
  const first = (part?.first ?? 0) + 1
  // By hand: the compiler leaves this one out, and each click drew it anew.
  const plan = useMemo(
    () => layOut(shown, first, { title, ...choices }, measure),
    [shown, first, title, choices, measure]
  )

  useLayoutEffect(() => {
    if (canvas.current && plan) draw(canvas.current, plan, look, measure)
  }, [plan, look, measure])

  const change = (change: Partial<Choices>) => {
    rememberChoice(change)
    setStyle(start({ ...choices, ...change }))
  }
  const copy = async () => {
    if (!canvas.current) return
    const why = await failure(putPicture(pngOf(canvas.current)))
    setProblem(why && t('copy.failed', { why }))
    if (why !== null) return
    setIsCopied(true)
    setTimeout(() => setIsCopied(false), COPIED_FOR)
  }
  const save = async () => {
    if (!canvas.current || isBusy) return
    setIsBusy(true)
    const name = title.trim() || t('code.picture.fileName')
    setProblem(await failure(saveAs(canvas.current, name)))
    setIsBusy(false)
  }

  return (
    <>
      <div className="dialog-scroll grid max-h-[calc(100vh-13rem)] gap-4 overflow-x-hidden">
        {plan ? (
          <div className="grid max-h-[max(9rem,calc(100vh-29rem))] justify-items-center overflow-y-auto">
            <canvas
              ref={canvas}
              role="img"
              aria-label={t('code.picture.preview')}
              className="h-auto max-w-full"
              style={{ width: plan.width }}
            />
          </div>
        ) : (
          <Banner status="warning">
            {t('code.picture.tooLong', {
              count: shown.length,
              most: MOST_ROWS,
            })}
          </Banner>
        )}
        <dl className="grid grid-cols-[fit-content(40%)_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 text-ui">
          {selected && (
            <Row label={t('code.picture.lines')}>
              <Segmented
                label={t('code.picture.lines')}
                value={isAll ? 'all' : 'selected'}
                options={[
                  {
                    value: 'selected',
                    label: t('code.picture.onlyLines', {
                      count: selected.last - selected.first + 1,
                      first: selected.first + 1,
                      last: selected.last + 1,
                    }),
                  },
                  { value: 'all', label: t('code.picture.allLines') },
                ]}
                onChange={value => setIsAll(value === 'all')}
              />
            </Row>
          )}
          <Row label={t('code.picture.ground')}>
            <Segmented
              label={t('code.picture.ground')}
              value={choices.isTinted ? 'tinted' : 'plain'}
              options={[
                { value: 'plain', label: t('code.picture.plain') },
                { value: 'tinted', label: t('code.picture.tinted') },
              ]}
              onChange={value => change({ isTinted: value === 'tinted' })}
            />
          </Row>
          <Row label={t('code.picture.colors')}>
            <Segmented
              label={t('code.picture.colors')}
              value={choices.isDark ? 'dark' : 'light'}
              options={[
                { value: 'light', label: t('code.picture.light') },
                { value: 'dark', label: t('code.picture.dark') },
              ]}
              onChange={value => change({ isDark: value === 'dark' })}
            />
          </Row>
          <Labelled label={t('code.picture.numbers')}>
            {id => (
              <Switch
                id={id}
                checked={choices.hasNumbers}
                onCheckedChange={hasNumbers => change({ hasNumbers })}
              />
            )}
          </Labelled>
          <Labelled label={t('code.picture.name')}>
            {id => (
              <Input
                id={id}
                value={title}
                spellCheck={false}
                placeholder={t('code.picture.nameExample')}
                className="max-w-80"
                onChange={event => setTitle(event.target.value)}
              />
            )}
          </Labelled>
        </dl>
      </div>
      {problem !== null && (
        <Banner status="error" className="break-words">
          {problem}
        </Banner>
      )}
      <DialogFooter>
        <Button
          variant="outline"
          disabled={!plan}
          loading={isBusy}
          onClick={() => void save()}
        >
          {t('code.picture.save')}
        </Button>
        <Button autoFocus disabled={!plan} onClick={() => void copy()}>
          <span aria-live="polite">
            {t(isCopied ? 'copy.done' : 'code.picture.copy')}
          </span>
        </Button>
      </DialogFooter>
    </>
  )
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  )
}

/** A row whose name belongs to one field: a click on it goes there. */
function Labelled({
  label,
  children,
}: {
  label: string
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return <Row label={<label htmlFor={id}>{label}</label>}>{children(id)}</Row>
}
