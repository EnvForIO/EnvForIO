/**
 * The middle pane: a full page (calendar, stats, research…), a project page, or the selected built-in list.
 */
import { usePageMotion } from '@/hooks/use-page-motion'
import { useUIStore } from '@/store/ui-store'
import { ProjectPage } from './projects/ProjectPage'
import { TaskListPage } from './tasks/TaskListPage'
import { CalendarPage } from './calendar/CalendarPage'
import { StatsPage } from './stats/StatsPage'
import { IdeasPage } from './ideas/IdeasPage'
import { PapersPage } from './papers/PapersPage'
import { SubmissionsTab } from './submissions/SubmissionsTab'
import { PaperMapPage } from './papers/map/PaperMapPage'
import { MonitorPage } from './monitor/MonitorPage'
import { ResearchLayout } from './research/ResearchLayout'
import { ResearchPage } from './research/ResearchPage'
import { isResearchTab } from './research/tabs'
import { GraphPage } from './notes/graph/GraphPage'
import { NotesPage } from './notes/NotesPage'
import { ReaderPage } from './reader/ReaderPage'

export function MainPane() {
  usePageMotion()
  const projectId = useUIStore(state => state.selectedProjectId)
  const page = useUIStore(state => state.page)
  if (isResearchTab(page)) {
    return (
      <ResearchLayout tab={page}>
        {page === 'research' && <ResearchPage />}
        {page === 'ideas' && <IdeasPage />}
        {page === 'submissions' && <SubmissionsTab />}
        {page === 'papers' && <PapersPage />}
      </ResearchLayout>
    )
  }
  if (page === 'paperMap')
    return (
      <ResearchLayout tab="papers">
        <div className="pane">
          <PaperMapPage />
        </div>
      </ResearchLayout>
    )
  if (page === 'calendar')
    return (
      <div className="pane">
        <CalendarPage />
      </div>
    )
  if (page === 'stats')
    return (
      <div className="pane">
        <StatsPage />
      </div>
    )
  if (page === 'monitor') return <MonitorPage />
  if (page === 'notes') return <NotesPage />
  if (page === 'noteGraph') return <GraphPage />
  if (page === 'reader') return <ReaderPage />
  return projectId === null ? (
    <TaskListPage />
  ) : (
    <div className="pane">
      <ProjectPage projectId={projectId} />
    </div>
  )
}
