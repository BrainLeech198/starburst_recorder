import { useState } from 'react'
import type { HealthTraining, TrainingExerciseTag } from '@/core/db/schema'
import { formatDate } from '@/core/utils/dateKey'
import { useI18n } from '@/shared/i18n/context'
import type { MessageKey } from '@/shared/i18n/messages/zh'
import { exerciseProgressOf } from './trainingProgress'

const MUSCLES = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'fullBody', 'cardio']

export default function TrainingProgressPanel({
  trainings,
  exerciseTags = [],
}: {
  trainings: HealthTraining[]
  exerciseTags?: TrainingExerciseTag[]
}) {
  const { t } = useI18n()
  const [dismissed, setDismissed] = useState<Record<string, boolean>>({})
  const [showAll, setShowAll] = useState(false)
  const progress = exerciseProgressOf(trainings, exerciseTags)
  const visibleProgress = showAll ? progress : progress.slice(0, 3)
  const hiddenCount = Math.max(0, progress.length - visibleProgress.length)
  const counts: Record<string, number> = {}
  for (const training of trainings) {
    if (training.deletedAt !== null) continue
    for (const exercise of training.exercises ?? []) {
      counts[exercise.muscle] = (counts[exercise.muscle] ?? 0) + 1
    }
  }

  return (
    <section className="mt-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-sm font-medium text-fg">{t('training.progressTitle')}</h2>
        {progress.length > 0 && (
          <span className="shrink-0 rounded-full bg-surface-2 px-2 py-1 text-[11px] text-muted">
            {t('training.exerciseCount', { n: progress.length })}
          </span>
        )}
      </div>
      <p className="m-0 mt-1 text-xs text-muted">{t('training.progressRange', { n: 30 })}</p>

      <div className="mt-3">
        <h3 className="m-0 text-xs font-medium text-fg">{t('training.coverageTitle')}</h3>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {MUSCLES.filter((muscle) => (counts[muscle] ?? 0) > 0).map((muscle) => (
            <span key={muscle} className="rounded-full bg-surface-2 px-2 py-1 text-[11px] text-muted">
              {t(`training.muscle.${muscle}` as MessageKey)} {counts[muscle]}
            </span>
          ))}
          {(counts.other ?? 0) > 0 && (
            <span className="rounded-full bg-surface-2 px-2 py-1 text-[11px] text-muted">
              {t('training.unclassifiedCoverage', { n: counts.other })}
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {progress.length === 0 ? (
          <p className="m-0 py-3 text-center text-xs text-muted">{t('training.progressEmpty')}</p>
        ) : visibleProgress.map((item) => {
          const reps = item.points.map((point) => point.reps).filter((value): value is number => value !== null)
          const maxReps = reps.length ? Math.max(...reps) : null
          const loads = item.points.map((point) => point.loadKg).filter((value): value is number => value !== null)
          const maxLoad = loads.length ? Math.max(...loads) : null
          const chart = reps.slice().reverse()
          const chartMin = chart.length ? Math.min(...chart) : 0
          const chartSpan = Math.max((chart.length ? Math.max(...chart) : 0) - chartMin, 1)
          const coordinates = chart.map((value, index) => {
            const x = chart.length < 2 ? 50 : 6 + (88 * index) / (chart.length - 1)
            const y = 30 - ((value - chartMin) / chartSpan) * 24
            return `${x},${y}`
          })
          return (
            <details key={item.name} className="group rounded-xl border border-line px-3 py-2">
              <summary className="cursor-pointer">
                <div className="min-w-0">
                  <span className="inline-flex max-w-full truncate rounded-full bg-brand/10 px-2.5 py-1 text-sm font-medium text-brand">
                    {item.name}
                  </span>
                  <p className="m-0 mt-1 break-words text-[11px] text-muted">
                    {t('training.maxReps')}: {maxReps ?? '—'} · {t('training.maxLoad')}:{' '}
                    {maxLoad === null ? t('training.volumeUnavailable') : `${maxLoad} kg`}
                  </p>
                </div>
              </summary>
              {coordinates.length > 1 && (
                <svg viewBox="0 0 100 34" role="img" aria-label={t('training.progressTitle')} className="mt-2 h-12 w-full">
                  <polyline points={coordinates.join(' ')} fill="none" stroke="currentColor" strokeWidth="2" className="text-brand" />
                </svg>
              )}
              <ol className="m-0 mt-2 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-[10px] text-muted">
                {item.points.slice(0, 4).map((point, index) => (
                  <li key={`${point.dateKey}:${point.time}:${index}`}>
                    {formatDate(point.dateKey, t)} · {point.reps ?? '—'} / {point.loadKg === null ? '—' : `${point.loadKg} kg`}
                  </li>
                ))}
              </ol>
              {item.plateau && !dismissed[item.name] && (
                <div className="mt-2 flex items-start justify-between gap-2 rounded-lg bg-surface-2 p-2">
                  <p className="m-0 text-[11px] text-muted">{t('training.plateauHint')}</p>
                  <button
                    type="button"
                    onClick={() => setDismissed((current) => ({ ...current, [item.name]: true }))}
                    className="shrink-0 text-[11px] text-brand"
                  >
                    {t('training.dismissHint')}
                  </button>
                </div>
              )}
            </details>
          )
        })}
      </div>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mt-2 w-full rounded-lg border border-line py-2 text-xs text-muted transition-colors hover:text-fg"
        >
          {t('training.progressMore', { n: hiddenCount })}
        </button>
      )}
      {showAll && progress.length > 3 && (
        <button
          type="button"
          onClick={() => setShowAll(false)}
          className="mt-2 w-full rounded-lg py-2 text-xs text-muted transition-colors hover:text-fg"
        >
          {t('training.progressLess')}
        </button>
      )}
    </section>
  )
}
