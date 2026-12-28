/**
 * The buttons on a paper of the Library: open its PDF in Zotero, where
 * reading happens, plan to read it today, and the rest in a menu.
 */
import { useTranslation } from 'react-i18next'
import { BookOpenIcon, SunIcon } from 'lucide-react'
import { toast } from 'sonner'
import { errorText } from '@/api/papers'
import {
  openInZotero,
  useReadToday,
  useZoteroItem,
  type LibraryRef,
} from '@/api/zotero'
import { Button } from '@/components/ui/button'
import { PaperMenu } from './PaperMenu'

/** The row of buttons on one paper; those for Zotero only if it is there. */
export function PaperActions({
  paper,
  title,
  children,
}: {
  paper: LibraryRef
  title: string
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  const key = paper.zoteroKey
  const { data } = useZoteroItem(key)
  return (
    // One row also in the smallest window: there without the icons.
    <div className="@container">
      <div className="flex flex-wrap items-center gap-1.5 [&_svg]:hidden @sm:[&_svg]:block">
        {key && data?.item.hasPdf && (
          <Button size="sm" onClick={() => void openInZotero(key, 'Pdf')}>
            <BookOpenIcon className="size-3.5" />
            {t(`zotero.open.${data.item.fileType ?? 'Pdf'}`)}
          </Button>
        )}
        <ReadToday refs={[paper]} />
        {children}
        <PaperMenu
          refs={[paper]}
          title={title}
          canCite={!data?.item.fileType}
        />
      </div>
    </div>
  )
}

/** Adds "Read: <title>" to My Day, with a link back to the paper. */
export function ReadToday({ refs }: { refs: LibraryRef[] }) {
  const { t } = useTranslation()
  const readToday = useReadToday()
  const add = () =>
    readToday.mutateAsync(refs).then(
      count =>
        count === 0
          ? toast(t('library.inMyDay'))
          : toast.success(t('library.addedToMyDay', { count })),
      (error: unknown) => toast.error(errorText(error))
    )
  return (
    <Button
      size="sm"
      variant="outline"
      title={t('library.readTodayHint')}
      onClick={() => void add()}
    >
      <SunIcon className="size-3.5" />
      {t('library.readToday')}
    </Button>
  )
}
