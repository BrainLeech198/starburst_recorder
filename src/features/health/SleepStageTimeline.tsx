import type { HealthSleep, SleepStage } from '@/core/db/schema'
import { useI18n } from '@/shared/i18n/context'
import { sleepMinutes, sleepParts, sleepTimelineSegments, sleepWakeStats } from './sleepMath'

const STAGES: SleepStage[] = ['awake', 'rem', 'light', 'deep']
const STAGE_COLORS: Record<SleepStage, string> = {
  awake: 'bg-rose-500',
  rem: 'bg-violet-500',
  light: 'bg-sky-400',
  deep: 'bg-indigo-600',
}
const STAGE_LABEL_KEYS = {
  awake: 'health.sleepAwake',
  rem: 'health.sleepRem',
  light: 'health.sleepLight',
  deep: 'health.sleepDeep',
} as const

/** 在床时段内按时间绘制分期；只有汇总时用比例条呈现，不猜阶段先后。 */
export default function SleepStageTimeline({ sleep }: { sleep: HealthSleep }) {
  const { t } = useI18n()
  const segments = sleepTimelineSegments(sleep)
  const inBedTotal = sleepMinutes(sleep.bedtime, sleep.wakeTime)
  const wakes = sleepWakeStats(sleep)
  const stageTotals: Record<SleepStage, number | null> = {
    awake: wakes.minutes,
    deep: sleep.deepMinutes,
    light: sleep.lightMinutes,
    rem: sleep.remMinutes,
  }
  const hasStageTotals = [sleep.deepMinutes, sleep.lightMinutes, sleep.remMinutes].some(
    (value) => typeof value === 'number',
  )
  const hasTimeline = segments.length > 0
  const estimated = (sleep.stageEvents ?? []).some((event) => event.estimated === true) ||
    (sleep.wakeEvents ?? []).some((event) => event.estimated === true)
  const hasStageTimeline = (sleep.stageEvents ?? []).some((event) => event.stage !== 'awake')
  const shownStages = STAGES.filter(
    (stage) => typeof stageTotals[stage] === 'number' || segments.some((s) => s.stage === stage),
  )
  if (!hasStageTotals && !hasTimeline) return null

  const knownStageTotal = [sleep.deepMinutes, sleep.lightMinutes, sleep.remMinutes].reduce<number>(
    (sum, value) => sum + (value ?? 0),
    0,
  )

  return (
    <div className="mt-3 rounded-lg border border-line bg-surface-2/60 p-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <span className="text-[11px] font-medium text-fg">
          {t(hasTimeline ? 'health.sleepTimelineTitle' : 'health.sleepStageOverview')}
        </span>
        {estimated && (
          <span className="text-[10px] text-warning">{t('health.sleepTimelineEstimated')}</span>
        )}
      </div>

      {hasStageTimeline ? (
        <div className="mt-2 space-y-1.5">
          {shownStages.map((stage) => {
            const stageSegments = segments.filter((segment) => segment.stage === stage)
            const value = stageTotals[stage]
            const parts = typeof value !== 'number' ? null : sleepParts(value)
            return (
              <div key={stage} className="grid grid-cols-[5.2rem_1fr_auto] items-center gap-2">
                <span className="flex min-w-0 items-center gap-1.5 text-[10px] text-muted">
                  <span className={`h-2 w-2 shrink-0 rounded-sm ${STAGE_COLORS[stage]}`} />
                  {t(STAGE_LABEL_KEYS[stage])}
                </span>
                <span
                  className="relative h-2 overflow-hidden rounded-sm bg-line/60"
                  role="img"
                  aria-label={t('health.sleepStageRow', {
                    label: t(STAGE_LABEL_KEYS[stage]),
                    m: value ?? 0,
                  })}
                >
                  {inBedTotal > 0 && stageSegments.map((segment, index) => (
                    <span
                      key={`${segment.startMin}-${index}`}
                      className={`absolute inset-y-0 ${STAGE_COLORS[stage]}`}
                      style={{
                        left: `${(segment.startMin / inBedTotal) * 100}%`,
                        width: `${(segment.durationMin / inBedTotal) * 100}%`,
                      }}
                    />
                  ))}
                </span>
                <span className="min-w-[3.4rem] text-right text-[10px] tabular-nums text-muted">
                  {parts ? t('health.sleepDuration', parts) : '—'}
                </span>
              </div>
            )
          })}
          <div className="flex justify-between pl-[5.7rem] text-[9px] tabular-nums text-muted">
            <span>{sleep.bedtime}</span>
            <span>{sleep.wakeTime}</span>
          </div>
        </div>
      ) : (
        <>
          {knownStageTotal > 0 && (
            <div
              className="mt-2 flex h-2 overflow-hidden rounded-sm bg-line/60"
              role="img"
              aria-label={t('health.sleepStageDistribution')}
            >
              {(['deep', 'light', 'rem'] as const).map((stage) => {
                const value = stageTotals[stage] ?? 0
                if (value <= 0) return null
                return (
                  <span
                    key={stage}
                    className={STAGE_COLORS[stage]}
                    style={{ width: `${(value / knownStageTotal) * 100}%` }}
                  />
                )
              })}
            </div>
          )}
          <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-3 gap-y-1 p-0">
            {(['deep', 'light', 'rem'] as const)
              .filter((stage) => typeof stageTotals[stage] === 'number')
              .map((stage) => {
                const label = t(STAGE_LABEL_KEYS[stage])
                return (
                  <li key={stage} className="flex items-center gap-1 text-[10px] text-muted">
                    <span className={`h-2 w-2 rounded-sm ${STAGE_COLORS[stage]}`} />
                    {t('health.sleepStageRow', { label, m: stageTotals[stage] ?? 0 })}
                  </li>
                )
              })}
            {!hasTimeline && typeof wakes.minutes === 'number' && (
              <li className="flex items-center gap-1 text-[10px] text-muted">
                <span className={`h-2 w-2 rounded-sm ${STAGE_COLORS.awake}`} />
                {t('health.sleepAwakeDuration', sleepParts(wakes.minutes))}
              </li>
            )}
          </ul>
          {hasTimeline && (
            <div className="mt-2 grid grid-cols-[5.2rem_1fr_auto] items-center gap-2">
              <span className="flex items-center gap-1.5 text-[10px] text-muted">
                <span className={`h-2 w-2 rounded-sm ${STAGE_COLORS.awake}`} />
                {t(STAGE_LABEL_KEYS.awake)}
              </span>
              <span className="relative h-2 overflow-hidden rounded-sm bg-line/60">
                {inBedTotal > 0 && segments.filter((segment) => segment.stage === 'awake').map((segment, index) => (
                  <span
                    key={`${segment.startMin}-${index}`}
                    className={`absolute inset-y-0 ${STAGE_COLORS.awake}`}
                    style={{
                      left: `${(segment.startMin / inBedTotal) * 100}%`,
                      width: `${(segment.durationMin / inBedTotal) * 100}%`,
                    }}
                  />
                ))}
              </span>
              <span className="min-w-[3.4rem] text-right text-[10px] tabular-nums text-muted">
                {wakes.minutes === null
                  ? '—'
                  : t('health.sleepAwakeDuration', sleepParts(wakes.minutes))}
              </span>
            </div>
          )}
          {hasTimeline && (
            <div className="flex justify-between pl-[5.7rem] text-[9px] tabular-nums text-muted">
              <span>{sleep.bedtime}</span>
              <span>{sleep.wakeTime}</span>
            </div>
          )}
        </>
      )}
    </div>
  )
}
