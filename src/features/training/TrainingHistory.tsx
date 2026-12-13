import { useMemo, useState } from 'react'
import type { HealthTraining, TrainingExercise } from '@/core/db/schema'
import { formatDate, shiftDay, todayKey } from '@/core/utils/dateKey'
import { useI18n } from '@/shared/i18n/context'
import Modal from '@/shared/ui/Modal'
import { GHOST_BUTTON } from '@/shared/ui/buttonStyles'
import { setLoadText, trainingLabel } from './trainingMath'
import { exerciseProgressOf } from './trainingProgress'
import HistoryRenameDialog from './HistoryRenameDialog'

export type ExerciseVisit = { training: HealthTraining; exercise: TrainingExercise }

export default function TrainingHistory({
  trainings, onOpen,
}: {
  trainings: HealthTraining[] | undefined
  onOpen: (training: HealthTraining) => void
}) {
  const { t } = useI18n()
  const [selected, setSelected] = useState('')
  const [renaming, setRenaming] = useState(false)
  const groups = useMemo(() => {
    const result = new Map<string, ExerciseVisit[]>()
    for (const training of [...(trainings ?? [])].reverse()) {
      for (const exercise of training.exercises) {
        const name = exercise.name.trim()
        if (!name) continue
        const visits = result.get(name) ?? []
        visits.push({ training, exercise })
        result.set(name, visits)
      }
    }
    return result
  }, [trainings])
  const trends = useMemo(() => {
    const today = todayKey()
    return new Map(exerciseProgressOf((trainings ?? []).filter((row) =>
      row.dateKey >= shiftDay(today, -29) && row.dateKey <= today,
    )).map((item) => [item.name, item.points.flatMap((point) => point.reps === null ? [] : [point.reps]).reverse()]))
  }, [trainings])
  const visits = groups.get(selected) ?? []
  return (
    <section className="mt-3 space-y-2">
      {trainings === undefined && <p>{t('common.loading')}</p>}
      {trainings !== undefined && groups.size === 0 && <p>{t('training.progressEmpty')}</p>}
      {[...groups].map(([name, rows]) => {
        const reps = trends.get(name) ?? []
        return (
          <button key={name} type="button" onClick={() => setSelected(name)}
            className="block w-full rounded-xl border border-line bg-surface p-3 text-left">
            <span className="block break-words font-medium">{name}</span>
            <span className="block text-xs text-muted">{formatDate(rows[0].training.dateKey, t)} · {t('training.historyCount', { n: new Set(rows.map((row) => row.training.id)).size })}</span>
            {reps.length > 1 && <span className="block break-words text-xs text-muted">{t('training.historyTrend')} · {reps.join(' → ')}</span>}
          </button>
        )
      })}
      {selected && !renaming && (
        <Modal size="sm" label={selected} onClose={() => setSelected('')}>
          <h2 className="break-words text-base font-medium">{selected}</h2>
          <p className="text-xs text-muted">{t('training.exerciseHistory')}</p>
          <div className="my-3 space-y-2">
            {visits.map(({ training, exercise }) => (
              <button key={JSON.stringify([training.id, exercise.id])} type="button"
                className="block w-full rounded-lg border border-line p-3 text-left"
                onClick={() => { setSelected(''); onOpen(training) }}>
                <span className="block">{formatDate(training.dateKey, t)} {training.time}</span>
                <span className="block break-words text-xs text-muted">{trainingLabel(training) || exercise.name} · #{training.exercises.indexOf(exercise) + 1} · {t('training.setCount', { n: exercise.sets.length })}</span>
                <span className="block break-words text-xs text-muted">{exercise.sets.map((set) => setLoadText(set, t)).filter(Boolean).join(' / ')}</span>
              </button>
            ))}
          </div>
          {visits.length > 0 && <button type="button" className={GHOST_BUTTON} onClick={() => setRenaming(true)}>{t('training.historyRename')}</button>}
          <button type="button" className={GHOST_BUTTON} onClick={() => setSelected('')}>{t('common.cancel')}</button>
        </Modal>
      )}
      {renaming && <HistoryRenameDialog visits={visits} onClose={() => setRenaming(false)} />}
    </section>
  )
}
