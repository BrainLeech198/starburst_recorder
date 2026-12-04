/**
 * 日程页：上面是这一天实际发生的安排，下面只列出所选日期仍有效的定期任务定义。
 *
 * 一次性日程和定期任务共用一条时间轴：定期任务不预先展开成很多条记录，
 * 每个日期现场算「今天该不该做」，所以改一次周几，过去的勾也不会跟着变。
 */
import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import type { ScheduleItem } from '@/core/db/schema'
import type { DiaryImage } from '@/core/db/schema'
import { useLiveQuery } from '@/core/db/live'
import { formatDate, isDateKey, shiftDay, todayKey } from '@/core/utils/dateKey'
import { useToast } from '@/app/providers/ToastProvider'
import { useI18n } from '@/shared/i18n/context'
import type { MessageKey } from '@/shared/i18n/messages/zh'
import EmptyState from '@/shared/ui/EmptyState'
import ConfirmDialog from '@/shared/ui/ConfirmDialog'
import DayNav from '@/shared/ui/DayNav'
import { useDaySwipe } from '@/shared/ui/useDaySwipe'
import { ROW_ACTION, SOLID_SMALL_BUTTON } from '@/shared/ui/buttonStyles'
import { Icon } from '@/shared/ui/icons'
import DatePickerDialog from '@/features/diary/DatePickerDialog'
import ViewTabs from '@/features/calendar/ViewTabs'
import ScheduleDialog from './ScheduleDialog'
import {
  checkInHistory,
  checkInFor,
  checkInPatch,
  donePatch,
  isDoneOn,
  occurrencesOn,
  undoCheckInPatch,
} from './scheduleMath'
import ScheduleCheckInDialog from './ScheduleCheckInDialog'
import SchedulePostcardDialog from './SchedulePostcardDialog'
import { buildDailyPostcardData } from './schedulePostcard'
import {
  removeSchedule,
  saveSchedule,
  schedules,
} from './scheduleRepo'

const LIST =
  'm-0 flex list-none flex-col divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface p-0'

export default function SchedulePage() {
  const { t } = useI18n()
  const { showToast } = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const returnToDay = (location.state as { returnToDay?: boolean } | null)?.returnToDay === true
  const [params, setParams] = useSearchParams()
  const dateParam = params.get('date')
  const dayKey = isDateKey(dateParam) ? dateParam : todayKey()

  const scheduleResult = useLiveQuery(() => schedules(), [])
  const loading = scheduleResult === undefined
  const items = scheduleResult ?? []

  const [dialog, setDialog] = useState<{ value: ScheduleItem | null } | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<ScheduleItem | null>(null)
  const [checkInItem, setCheckInItem] = useState<ScheduleItem | null>(null)
  const [postcardOpen, setPostcardOpen] = useState(false)

  const storedCheckInItem = checkInItem
    ? items.find((item) => item.id === checkInItem.id)
    : undefined
  const activeCheckInItem = checkInItem
    ? storedCheckInItem && storedCheckInItem.updatedAt > checkInItem.updatedAt
      ? storedCheckInItem
      : checkInItem
    : null
  const today = occurrencesOn(items, dayKey)
  // 下方是定期任务管理列表，按生效日期范围筛选；周几是否命中只影响上方当天安排。
  const recurring = items.filter(
    (item) =>
      item.repeat !== 'none' &&
      item.dateKey <= dayKey &&
      (!item.endDate || item.endDate >= dayKey),
  )

  /** 换天把日期写进地址栏：从日历 / 一天一页跳进来都停在同一处 */
  function goDay(next: string) {
    setParams({ date: next }, { replace: true })
  }

  const swipe = useDaySwipe(
    () => goDay(shiftDay(dayKey, -1)),
    () => goDay(shiftDay(dayKey, 1)),
  )

  /** 重复方式的短说明：一次性 / 每天 / 每周一、三 */
  function repeatLabel(item: ScheduleItem): string {
    if (item.repeat === 'daily') return t('schedule.everyDay')
    if (item.repeat === 'weekly') {
      const names = item.weeklyDays
        .map((day) => t(('date.weekdayShort' + (day % 7)) as MessageKey))
        .join('、')
      return t('schedule.everyWeek', { days: names })
    }
    if (item.repeat === 'monthly') return t('schedule.everyMonth', { days: (item.monthlyDays ?? []).join('/') })
    if (item.repeat === 'yearly') return t('schedule.everyYear', { dates: (item.yearlyDates ?? []).join('/') })
    return t('schedule.onlyOnce')
  }

  async function saveCheckIn(
    recordDateKey: string,
    note: string,
    photos: DiaryImage[],
    recordedAt: number | null,
    recordCode: string | null,
  ) {
    const item = activeCheckInItem
    if (!item) return
    const completionTime = recordedAt ?? (
      item.repeat === 'none' && isDoneOn(item, recordDateKey)
        ? item.doneAt ?? Date.now()
        : Date.now()
    )
    const completedItem = {
      ...item,
      ...donePatch(item, recordDateKey, true, completionTime),
    }
    const savedItem = await saveSchedule({
      ...completedItem,
      ...checkInPatch(completedItem, recordDateKey, { note, photos }, recordedAt, true, recordCode),
    })
    setCheckInItem(savedItem)
  }

  async function undoCheckIn(recordDateKey: string) {
    const item = activeCheckInItem
    if (!item) return
    const savedItem = await saveSchedule({
      ...item,
      ...donePatch(item, recordDateKey, false),
      ...undoCheckInPatch(item, recordDateKey),
    })
    setCheckInItem(savedItem)
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    await removeSchedule(pendingDelete.id)
    setPendingDelete(null)
    showToast({ message: t('schedule.deleted') })
  }

  function isTodayRow(item: ScheduleItem) {
    return isDoneOn(item, dayKey)
  }

  const postcardData = buildDailyPostcardData(items, dayKey)

  return (
    <div
      className={`mx-auto w-full max-w-2xl p-4 ${swipe.animationClass}`}
      onTouchStart={swipe.onTouchStart}
      onTouchEnd={swipe.onTouchEnd}
      onAnimationEnd={swipe.onAnimationEnd}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="m-0 flex items-center gap-1.5 text-lg font-medium text-fg">
          <Icon name="list" className="h-4 w-4 shrink-0" />
          {t('schedule.title')}
        </h1>
        <div className="ml-auto flex items-center gap-2">
          <Link
            to="/schedule/trash"
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:text-brand"
          >
            <Icon name="trash" className="h-3.5 w-3.5 shrink-0" />
            {t('schedule.trash')}
          </Link>
          <button
            type="button"
            onClick={() => setDialog({ value: null })}
            className={SOLID_SMALL_BUTTON}
          >
            <Icon name="plus" className="h-3.5 w-3.5 shrink-0" />
            {t('schedule.add')}
          </button>
        </div>
      </header>

      <ViewTabs active="schedule" dayKey={dayKey} />

      <DayNav
        dayKey={dayKey}
        onChange={goDay}
        onPick={() => setPickerOpen(true)}
        inset={false}
        labels={{
          prev: t('health.prevDay'),
          next: t('health.nextDay'),
          pick: t('health.pickDate'),
          today: t('health.backToToday'),
        }}
      />

      <div className="mb-2 mt-3 flex flex-wrap items-center gap-2">
        <h2 className="m-0 flex items-center gap-2 text-xs font-medium text-muted">
          <span>{t('schedule.daySection', { date: formatDate(dayKey, t) })}</span>
          <span className="rounded-full bg-surface px-1.5 py-0.5 text-[11px] leading-none">
            {today.length}
          </span>
        </h2>
        {postcardData.done > 0 && (
          <button
            type="button"
            onClick={() => setPostcardOpen(true)}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-brand/30 px-2.5 py-1 text-xs font-medium text-brand transition-colors hover:bg-brand/10"
          >
            <Icon name="share" className="h-3.5 w-3.5" />
            {t('schedule.postcard.create')}
          </button>
        )}
      </div>

      {loading ? (
        <div aria-hidden="true" className="rounded-2xl border border-line bg-surface px-3 py-4">
          <div className="h-4 w-2/3 rounded bg-surface-2" />
          <div className="mt-2 h-3 w-1/3 rounded bg-surface-2" />
        </div>
      ) : today.length === 0 ? (
        <EmptyState icon="🗓️" text={t('schedule.dayEmpty')} />
      ) : (
        <ul className={LIST}>
          {today.map((item) => {
            const done = isTodayRow(item)
            return (
              <li key={item.id} className="flex items-start gap-2 px-3 py-2">
                <button
                  type="button"
                  onClick={() => setCheckInItem(item)}
                  aria-pressed={done}
                  aria-label={done ? t('schedule.checkIn.open') : t('schedule.markDone')}
                  className="flex min-w-0 flex-1 items-start gap-2 rounded-lg px-1 py-0.5 text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <span
                    aria-hidden="true"
                    className={[
                      'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                      done ? 'border-brand bg-brand text-on-brand' : 'border-line text-transparent',
                    ].join(' ')}
                  >
                    <Icon name="check" className="h-3 w-3" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className={done ? 'min-w-0 truncate text-sm text-muted line-through' : 'min-w-0 truncate text-sm text-fg'}>
                        {item.time && <span className="mr-1.5 text-muted">{item.time}</span>}
                        {item.title}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-muted">{item.code}</span>
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted">
                      {repeatLabel(item)}
                      {item.remind && ` · ${t('schedule.remindOn')}`}
                      {item.note && ` · ${item.note}`}
                    </span>
                    {checkInFor(item, dayKey)?.note && (
                      <span className="mt-1 block line-clamp-2 text-xs text-brand">
                        {checkInFor(item, dayKey)?.note}
                      </span>
                    )}
                    {(checkInFor(item, dayKey)?.photos.length ?? 0) > 0 && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted">
                        <Icon name="image" className="h-3 w-3" />
                        {t('schedule.checkIn.photoAdded')}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDialog({ value: item })}
                  className={ROW_ACTION}
                >
                  {t('common.edit')}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDelete(item)}
                  className={ROW_ACTION}
                >
                  {t('common.delete')}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <h2 className="mb-2 mt-6 flex items-center gap-2 text-xs font-medium text-muted">
        <span>{t('schedule.recurringSection')}</span>
        <span className="rounded-full bg-surface px-1.5 py-0.5 text-[11px] leading-none">
          {recurring.length}
        </span>
      </h2>

      {loading ? (
        <div aria-hidden="true" className="rounded-2xl border border-line bg-surface px-3 py-4">
          <div className="h-4 w-1/2 rounded bg-surface-2" />
          <div className="mt-2 h-3 w-1/3 rounded bg-surface-2" />
        </div>
      ) : recurring.length === 0 ? (
        <EmptyState icon="🔁" text={t('schedule.recurringEmpty')} />
      ) : (
        <ul className={LIST}>
          {recurring.map((item) => (
            <li key={item.id} className="flex items-start gap-2 px-3 py-2">
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-surface-2 text-muted"
              >
                <Icon name="refresh" className="h-3 w-3" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm text-fg">
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 truncate">
                      {item.time && <span className="mr-1.5 text-muted">{item.time}</span>}
                      {item.title}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-muted">{item.code}</span>
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-muted">
                  {repeatLabel(item)}
                  {` · ${t('schedule.fieldStartDate')}: ${formatDate(item.dateKey, t)}`}
                  {item.endDate
                    ? ` · ${t('schedule.untilDate', { date: formatDate(item.endDate, t) })}`
                    : ` · ${t('schedule.endDateUnset')}`}
                  {item.remind && ` · ${t('schedule.remindOn')}`}
                </div>
              </div>
              <button type="button" onClick={() => setDialog({ value: item })} className={ROW_ACTION}>
                {t('common.edit')}
              </button>
              <button
                type="button"
                onClick={() => setPendingDelete(item)}
                className={ROW_ACTION}
              >
                {t('common.delete')}
              </button>
            </li>
          ))}
        </ul>
      )}

      {dialog && (
        <ScheduleDialog
          value={dialog.value}
          defaultDate={dayKey}
          onCancel={() => setDialog(null)}
          onSave={async (item) => {
            await saveSchedule(item)
            setDialog(null)
            showToast({ message: t('schedule.saved') })
            if (!dialog.value && returnToDay) navigate(`/day/${dayKey}`)
          }}
        />
      )}

      {activeCheckInItem && (
        <ScheduleCheckInDialog
          title={activeCheckInItem.title}
          dateKey={dayKey}
          existing={checkInFor(activeCheckInItem, dayKey)}
          history={checkInHistory(activeCheckInItem)}
          completed={isDoneOn(activeCheckInItem, dayKey)}
          onClose={() => setCheckInItem(null)}
          onSave={saveCheckIn}
          onUndo={undoCheckIn}
        />
      )}

      {postcardOpen && (
        <SchedulePostcardDialog
          items={today}
          dateKey={dayKey}
          onClose={() => setPostcardOpen(false)}
        />
      )}

      {pickerOpen && (
        <DatePickerDialog
          value={dayKey}
          onConfirm={(next) => {
            setPickerOpen(false)
            goDay(next)
          }}
          onCancel={() => setPickerOpen(false)}
        />
      )}

      {pendingDelete && (
        <ConfirmDialog
          title={t('schedule.deleteTitle')}
          description={t('schedule.deleteDesc')}
          confirmLabel={t('common.delete')}
          tone="warn"
          onConfirm={() => void confirmDelete()}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  )
}
