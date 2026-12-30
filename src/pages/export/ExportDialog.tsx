/**
 * Export a week, month or project: a preview of the list, and buttons for a
 * spreadsheet (CSV) and a calendar file (ICS).
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { exportCsv, exportIcs, useExport } from '@/api/export'
import { useToday } from '@/api/tasks'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { ExportScope } from '@/lib/tauri-bindings'
import { ExportTable } from './ExportTable'
import { scopeName } from './scope-name'
import { inRow } from '@/i18n/words'

interface Props {
  scope: ExportScope
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ExportDialog({ scope, open, onOpenChange }: Props) {
  const { t } = useTranslation()
  const { data } = useExport(scope, open)
  const today = useToday()
  const rows = data?.rows ?? []
  const undated = rows.filter(row => row.date === null).length

  const run = async (make: () => Promise<boolean>) => {
    try {
      if (await make()) toast(t('export.saved'))
    } catch (error) {
      toast.error(t('export.failed'), { description: errorText(error) })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100vh-4rem)] flex-col sm:max-w-[50rem]">
        <DialogHeader>
          <DialogTitle>{t('export.title')}</DialogTitle>
          {data && (
            <DialogDescription>
              {inRow(
                scopeName(scope, data.title, today),
                t('export.count', { count: rows.length })
              )}
            </DialogDescription>
          )}
        </DialogHeader>
        {data && (
          <>
            {/* As tall as its rows, up to the window; the scroll bar stands at
                the dialog's edge. */}
            <div className="-mx-6 max-h-120 min-h-0 overflow-y-auto px-6 [scrollbar-width:thin]">
              {rows.length === 0 ? (
                <p className="py-6 text-ui text-muted-foreground">
                  {t(
                    scope.kind === 'Project'
                      ? 'export.emptyProject'
                      : 'export.empty'
                  )}
                </p>
              ) : (
                <ExportTable
                  rows={rows}
                  hasProjects={
                    scope.kind !== 'Project' &&
                    rows.some(row => row.project !== null)
                  }
                />
              )}
            </div>
            <DialogFooter className="items-center">
              {undated > 0 && (
                <p className="me-auto text-xs text-muted-foreground">
                  {t('export.undated', { count: undated })}
                </p>
              )}
              <Button
                variant="outline"
                disabled={undated === rows.length}
                onClick={() => void run(() => exportIcs(scope, data.title))}
              >
                {t('export.ics')}
              </Button>
              <Button
                disabled={rows.length === 0}
                onClick={() => void run(() => exportCsv(scope, data.title))}
              >
                {t('export.csv')}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
