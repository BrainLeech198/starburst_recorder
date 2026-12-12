import { lazy } from 'react'
import { createHashRouter, Navigate, useLocation, type RouteObject } from 'react-router'
import AppShell from './layout/AppShell'
import RouteError from './RouteError'

/**
 * 页面全部走懒加载：首屏只拿首页和壳层，其余页面点开时再下。
 * 配合 AppShell 里的 Suspense，切换页面不会白屏。
 */
const HomePage = lazy(() => import('@/features/home/HomePage'))
const DiaryPage = lazy(() => import('@/features/diary/DiaryPage'))
const DiaryArchivePage = lazy(() => import('@/features/diary/DiaryArchivePage'))
const DiaryEditPage = lazy(() => import('@/features/diary/DiaryEditPage'))
const TrashPage = lazy(() => import('@/features/diary/TrashPage'))
const PresetsPage = lazy(() => import('@/features/diary/PresetsPage'))
const PresetTrashPage = lazy(() => import('@/features/diary/PresetTrashPage'))
const HealthPage = lazy(() => import('@/features/health/HealthPage'))
const HealthProfilePage = lazy(() => import('@/features/health/ProfilePage'))
const IntakesPage = lazy(() => import('@/features/health/IntakesPage'))
const SleepsPage = lazy(() => import('@/features/health/SleepsPage'))
const WeightsPage = lazy(() => import('@/features/health/WeightsPage'))
const WeightTrendPage = lazy(() => import('@/features/health/WeightTrendPage'))
const MeasurementsPage = lazy(() => import('@/features/health/MeasurementsPage'))
const InsightsPage = lazy(() => import('@/features/health/InsightsPage'))
const FoodLibraryPage = lazy(() => import('@/features/health/FoodLibraryPage'))
const FoodTrashPage = lazy(() => import('@/features/health/FoodTrashPage'))
const IntakeTrashPage = lazy(() => import('@/features/health/IntakeTrashPage'))
const SleepTrashPage = lazy(() => import('@/features/health/SleepTrashPage'))
const TrainingPage = lazy(() => import('@/features/training/TrainingPage'))
const TrainingTrashPage = lazy(() => import('@/features/training/TrainingTrashPage'))
const FinancePage = lazy(() => import('@/features/finance/FinancePage'))
const FinanceTrashPage = lazy(() => import('@/features/finance/FinanceTrashPage'))
const AssistantPage = lazy(() => import('@/features/assistant/AssistantPage'))
const SearchPage = lazy(() => import('@/features/search/SearchPage'))
const CalendarPage = lazy(() => import('@/features/calendar/CalendarPage'))
const DayPage = lazy(() => import('@/features/day/DayPage'))
const WeekPage = lazy(() => import('@/features/week/WeekPage'))
const ReviewPage = lazy(() => import('@/features/review/ReviewPage'))
const SchedulePage = lazy(() => import('@/features/schedule/SchedulePage'))
const ScheduleTrashPage = lazy(() => import('@/features/schedule/ScheduleTrashPage'))
const MePage = lazy(() => import('@/features/me/MePage'))
const AppDownloadPage = lazy(() => import('@/features/me/AppDownloadPage'))
const VersionPage = lazy(() => import('@/features/me/VersionPage'))
const OlderPage = lazy(() => import('@/features/me/OlderPage'))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'))
const AgentMenuPage = lazy(() => import('@/features/settings/AgentMenuPage'))
const AppearancePage = lazy(() => import('@/features/settings/AppearancePage'))
const LanguagePage = lazy(() => import('@/features/settings/LanguagePage'))
const BallPage = lazy(() => import('@/features/settings/BallPage'))
const AiPage = lazy(() => import('@/features/settings/AiPage'))
const MemoryPage = lazy(() => import('@/features/settings/MemoryPage'))
const SkillsPage = lazy(() => import('@/features/settings/SkillsPage'))
const PermissionPage = lazy(() => import('@/features/settings/PermissionPage'))
const ReasoningPage = lazy(() => import('@/features/settings/ReasoningPage'))
const DataPage = lazy(() => import('@/features/settings/DataPage'))
const CloudSyncPage = lazy(() => import('@/features/settings/CloudSyncPage'))
const LocalSyncServerPage = lazy(() => import('@/features/settings/LocalSyncServerPage'))
const ReminderPage = lazy(() => import('@/features/settings/ReminderPage'))
const NoticePage = lazy(() => import('@/features/notices/NoticePage'))
const SubscribePage = lazy(() => import('@/features/notices/SubscribePage'))
const FeedbackPage = lazy(() => import('@/features/notices/FeedbackPage'))
const QuickCapturePage = lazy(() => import('@/features/diary/QuickCapturePage'))

function LegacyTrainingRedirect() {
  const location = useLocation()
  const pathname = location.pathname.endsWith('/trash') ? '/training/trash' : '/training'
  return <Navigate to={{ pathname, search: location.search, hash: location.hash }} replace />
}

function withPageBoundary(children: RouteObject[]): RouteObject[] {
  return [{ errorElement: <RouteError />, children }]
}

export const router = createHashRouter([
  // 桌面版「快速记一笔」的独立小窗：不套 AppShell，没有导航栏
  { path: '/quick', element: <QuickCapturePage /> },
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteError />,
    children: withPageBoundary([
      { index: true, element: <HomePage /> },
      { path: 'diary', element: <DiaryPage /> },
      { path: 'diary/all', element: <DiaryArchivePage /> },
      { path: 'diary/trash', element: <TrashPage /> },
      // 静态段优先于 :code，别把 new 当成一条 7 位编号去查
      { path: 'diary/new', element: <DiaryEditPage /> },
      { path: 'diary/presets', element: <PresetsPage /> },
      { path: 'diary/presets/trash', element: <PresetTrashPage /> },
      { path: 'diary/:code', element: <DiaryEditPage /> },
      { path: 'health', element: <HealthPage /> },
      { path: 'health/profile', element: <HealthProfilePage /> },
      { path: 'health/foods', element: <FoodLibraryPage /> },
      { path: 'health/foods/trash', element: <FoodTrashPage /> },
      { path: 'health/intakes', element: <IntakesPage /> },
      { path: 'health/intakes/trash', element: <IntakeTrashPage /> },
      { path: 'health/sleeps', element: <SleepsPage /> },
      { path: 'health/sleeps/trash', element: <SleepTrashPage /> },
      { path: 'training', element: <TrainingPage /> },
      { path: 'training/trash', element: <TrainingTrashPage /> },
      // 老书签和外部链接继续可用，并保留日期参数。
      { path: 'health/training', element: <LegacyTrainingRedirect /> },
      { path: 'health/training/trash', element: <LegacyTrainingRedirect /> },
      { path: 'health/weights', element: <WeightsPage /> },
      { path: 'health/weights/trend', element: <WeightTrendPage /> },
      { path: 'health/measurements', element: <MeasurementsPage /> },
      { path: 'health/goals', element: <Navigate to="/health/insights" replace /> },
      { path: 'health/insights', element: <InsightsPage /> },
      { path: 'finance', element: <FinancePage /> },
      { path: 'finance/trash', element: <FinanceTrashPage /> },
      { path: 'assistant', element: <AssistantPage /> },
      { path: 'search', element: <SearchPage /> },
      { path: 'calendar', element: <CalendarPage /> },
      { path: 'day/:date', element: <DayPage /> },
      { path: 'week/:date', element: <WeekPage /> },
      { path: 'review', element: <ReviewPage /> },
      { path: 'schedule', element: <SchedulePage /> },
      { path: 'schedule/trash', element: <ScheduleTrashPage /> },
      { path: 'me', element: <MePage /> },
      { path: 'me/app', element: <AppDownloadPage /> },
      { path: 'me/version', element: <VersionPage /> },
      { path: 'me/older', element: <OlderPage /> },
      { path: 'me/settings', element: <SettingsPage /> },
      { path: 'me/settings/language', element: <LanguagePage /> },
      { path: 'me/settings/theme', element: <AppearancePage /> },
      { path: 'me/settings/data', element: <DataPage /> },
      { path: 'me/settings/cloud-sync', element: <CloudSyncPage /> },
      { path: 'me/settings/local-sync-server', element: <LocalSyncServerPage /> },
      { path: 'me/settings/reminders', element: <ReminderPage /> },
      { path: 'me/notices', element: <NoticePage /> },
      { path: 'me/settings/subscribe', element: <SubscribePage /> },
      { path: 'me/settings/feedback', element: <FeedbackPage /> },
      { path: 'me/agent', element: <AgentMenuPage /> },
      { path: 'me/agent/ball', element: <BallPage /> },
      { path: 'me/agent/ai', element: <AiPage /> },
      { path: 'me/agent/memory', element: <MemoryPage /> },
      { path: 'me/agent/skills', element: <SkillsPage /> },
      { path: 'me/agent/permission', element: <PermissionPage /> },
      { path: 'me/agent/reasoning', element: <ReasoningPage /> },
      // 设置页曾经在一级（/settings），老书签留个跳转，免得打开是一片空白
      { path: 'settings/*', element: <Navigate to="/me/settings" replace /> },
    ]),
  },
])
