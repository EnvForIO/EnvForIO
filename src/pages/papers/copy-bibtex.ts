/** Copies BibTeX and says so, also what had to be left out. */
import { toast } from 'sonner'
import { errorText } from '@/api/papers'
import { copyLibraryBibtex, type LibraryRef } from '@/api/zotero'
import i18n from '@/i18n/config'

export async function copyBibtex(refs: LibraryRef[]): Promise<void> {
  try {
    const { text, leftOut } = await copyLibraryBibtex(refs)
    // Files Zotero has no details of: there is nothing to cite.
    const without = i18n.t('library.leftOut', { count: leftOut })
    if (text === '') toast(without)
    else
      toast.success(i18n.t('papers.copied'), {
        description: leftOut > 0 ? without : undefined,
      })
  } catch (error) {
    toast.error(errorText(error))
  }
}
