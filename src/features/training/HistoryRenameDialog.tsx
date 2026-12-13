import { useState } from 'react'
import { formatDate } from '@/core/utils/dateKey'
import { useI18n } from '@/shared/i18n/context'
import Modal from '@/shared/ui/Modal'
import { GHOST_BUTTON, SOLID_BUTTON } from '@/shared/ui/buttonStyles'
import { INPUT } from '@/shared/ui/inputStyles'
import type { HealthTraining } from '@/core/db/schema'
import { saveHealthTraining } from './trainingRepo'
import type { ExerciseVisit } from './TrainingHistory'
import { setLoadText, trainingLabel } from './trainingMath'

export default function HistoryRenameDialog({ visits, onClose }: { visits: ExerciseVisit[]; onClose: () => void }) {
  const { t } = useI18n()
  const [selected, setSelected] = useState(() => new Set<string>())
  const [name, setName] = useState('')
  const [preview, setPreview] = useState<{ name: string; rows: ExerciseVisit[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ saved: number; failed: number } | null>(null)
  const keyOf = ({ training, exercise }: ExerciseVisit) => JSON.stringify([training.id, exercise.id])
  const rowsToChange = visits.filter((row) => selected.has(keyOf(row)) && row.exercise.name !== name.trim())

  async function apply() {
    if (!preview || busy) return
    setBusy(true)
    const changes = new Map<string, { training: HealthTraining; ids: Set<string> }>()
    for (const { training, exercise } of preview.rows) {
      const entry = changes.get(training.id) ?? { training, ids: new Set<string>() }
      entry.ids.add(exercise.id)
      changes.set(training.id, entry)
    }
    let saved = 0
    let failed = 0
    for (const { training, ids } of changes.values()) {
      try {
        const exercises = training.exercises.map((exercise) => {
          if (!ids.has(exercise.id)) return exercise
          const renamed = { ...exercise, name: preview.name }
          delete renamed.tagId
          return renamed
        })
        await saveHealthTraining({ ...training, exercises }, training.updatedAt)
        saved += ids.size
      } catch {
        failed += ids.size
      }
    }
    setResult({ saved, failed })
    setBusy(false)
  }

  return (
    <Modal size="sm" label={t('training.historyRename')} onClose={busy ? undefined : onClose}>
      <h2 className="text-base font-medium">{t('training.historyRename')}</h2>
      {result ? <p role="status">{t('training.historyRenameResult', result)}</p> : (
        <>
          {!preview && (
            <label className="block text-sm">
              {t('training.newExerciseName')}
              <input className={INPUT} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
            </label>
          )}
          <div className="my-3 space-y-2">
            {(preview?.rows ?? visits).map((row) => {
              const { training, exercise } = row
              const key = keyOf(row)
              return (
                <label key={key} className="flex items-start gap-2 rounded-lg border border-line p-2 text-sm">
                  {!preview && <input type="checkbox" checked={selected.has(key)} onChange={(event) => {
                    const checked = event.target.checked
                    setSelected((current) => {
                      const next = new Set(current)
                      if (checked) next.add(key)
                      else next.delete(key)
                      return next
                    })
                  }} />}
                  <span className="min-w-0 break-words">
                    {formatDate(training.dateKey, t)} {training.time} · {trainingLabel(training) || training.code} · #{training.exercises.indexOf(exercise) + 1}
                    <span className="block text-xs text-muted">
                      {exercise.name}{preview && ` → ${preview.name}`} · {t('training.setCount', { n: exercise.sets.length })}
                    </span>
                    <span className="block text-xs text-muted">{exercise.sets.map((set) => setLoadText(set, t)).filter(Boolean).join(' / ')}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={GHOST_BUTTON} disabled={busy} onClick={onClose}>
          {t(result ? 'common.confirm' : 'common.cancel')}
        </button>
        {!result && (preview ? (
          <>
            <button type="button" className={GHOST_BUTTON} disabled={busy} onClick={() => setPreview(null)}>{t('common.edit')}</button>
            <button type="button" className={SOLID_BUTTON} disabled={busy} onClick={() => void apply()}>{t('common.confirm')}</button>
          </>
        ) : (
          <button type="button" className={SOLID_BUTTON} disabled={!name.trim() || !rowsToChange.length}
            onClick={() => setPreview({ name: name.trim(), rows: rowsToChange })}>{t('training.renamePreview')}</button>
        ))}
      </div>
    </Modal>
  )
}
