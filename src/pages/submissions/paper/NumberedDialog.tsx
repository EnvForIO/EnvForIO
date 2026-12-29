/** Which of the items a reviewer numbered become points. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export function NumberedDialog({
  items,
  onClose,
  onAdd,
}: {
  items: string[]
  onClose: () => void
  onAdd: (quotes: string[]) => void
}) {
  const { t } = useTranslation()
  const [off, setOff] = useState<ReadonlySet<number>>(new Set())
  const chosen = items.filter((_, i) => !off.has(i))
  const toggle = (i: number) => {
    const next = new Set(off)
    if (!next.delete(i)) next.add(i)
    setOff(next)
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('submissions.review.numberedTitle')}</DialogTitle>
          <DialogDescription>
            {t('submissions.review.numberedHint')}
          </DialogDescription>
        </DialogHeader>
        <div className="dialog-scroll flex max-h-[55vh] flex-col">
          {items.map((item, i) => (
            <label key={i} className="flex items-start gap-3 py-2 text-ui">
              <Checkbox
                checked={!off.has(i)}
                onCheckedChange={() => toggle(i)}
                className="mt-0.5"
              />
              <span className="line-clamp-3 min-w-0 flex-1 break-words">
                {item}
              </span>
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('projects.cancel')}
          </Button>
          <Button
            disabled={chosen.length === 0}
            onClick={() => {
              onAdd(chosen)
              onClose()
            }}
          >
            {t('submissions.review.makePoints', { count: chosen.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
