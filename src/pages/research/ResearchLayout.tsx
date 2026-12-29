/**
 * Research as one page with tabs: Overview,
 * Ideas, Submissions and Library. Each tab is its own page underneath, so jumping to an
 * idea or the library from elsewhere opens the right tab.
 */
import { useTranslation } from 'react-i18next'
import { BarSlot } from '@/components/layout/BarSlot'
import { useUIStore } from '@/store/ui-store'
import { RESEARCH_TABS, type ResearchTab } from './tabs'

const LABEL: Record<ResearchTab, string> = {
  research: 'research.tab.overview',
  ideas: 'ideas.title',
  submissions: 'submissions.title',
  papers: 'papers.title',
}

export function ResearchLayout({
  tab,
  children,
}: {
  tab: ResearchTab
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const openPage = useUIStore(state => state.openPage)
  const openSubmission = useUIStore(state => state.openSubmission)

  return (
    <>
      <BarSlot>
        {/* The overview shows its title itself. */}
        {tab !== 'research' && (
          <h1 className="sr-only">{t('research.title')}</h1>
        )}
        <div
          role="tablist"
          data-tauri-drag-region
          className="flex h-full items-center gap-0.5 ps-1"
        >
          {RESEARCH_TABS.map(id => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === tab}
              // A second click leads from the page of a paper to all of them.
              onClick={() =>
                id === tab && id === 'submissions'
                  ? openSubmission(null)
                  : openPage(id)
              }
              className="bar-tab"
            >
              {t(LABEL[id])}
            </button>
          ))}
        </div>
      </BarSlot>
      {children}
    </>
  )
}
