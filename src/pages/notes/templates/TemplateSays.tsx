/** Above the text of a template: what it is, a note from it, and its fields. */
import { useTranslation } from 'react-i18next'
import { useNoteTemplates } from '@/api/note-templates'
import { editorAt } from '@/api/notes'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { fieldsOf } from './fields'
import { useTemplateStore } from './template-store'

export function TemplateSays({ path }: { path: string }) {
  const { t } = useTranslation()
  const { data } = useNoteTemplates()
  const ask = useTemplateStore(state => state.ask)
  // Not yet when it was just made.
  const isKnown = data?.templates.some(template => template.path === path)
  return (
    <div className="pt-1 pb-2 text-xs text-muted-foreground">
      <p>{t('templates.says')}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        <Button
          size="sm"
          variant="outline"
          disabled={!isKnown}
          onClick={() => ask(path)}
        >
          {t('templates.newFromIt')}
        </Button>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost">
              {t('templates.addField')}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-96 max-w-96">
            {fieldsOf(t).map(({ name, about }) => (
              <DropdownMenuItem
                key={name}
                // After the menu has given the focus back.
                onSelect={() =>
                  setTimeout(() => editorAt(path)?.insert(`{{${name}}}`))
                }
              >
                <span className="shrink-0">{name}</span>
                <span className="ms-auto truncate ps-6 text-xs text-muted-foreground">
                  {about}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
