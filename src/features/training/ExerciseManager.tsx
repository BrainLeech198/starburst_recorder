import { useState } from 'react'
import type { HealthProfile, TrainingExerciseTag } from '@/core/db/schema'
import { newId } from '@/core/utils/id'
import { healthProfile, saveHealthProfile } from '@/features/health/healthRepo'
import { emptyProfile } from '@/features/health/healthMath'
import { useI18n } from '@/shared/i18n/context'
import Modal from '@/shared/ui/Modal'
import { GHOST_BUTTON, SOLID_BUTTON } from '@/shared/ui/buttonStyles'
import { INPUT } from '@/shared/ui/inputStyles'
import { planOfProfile } from './trainingPlan'
import { EXERCISE_LIBRARY, resolveExercise } from './exerciseLibrary'

export default function ExerciseManager({ profile, onClose }: { profile: HealthProfile | undefined; onClose: () => void }) {
  const { t } = useI18n()
  const tags = planOfProfile(profile).exerciseTags ?? []
  const [editing, setEditing] = useState<TrainingExerciseTag | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<TrainingExerciseTag | null>(null)

  async function save(remove: TrainingExerciseTag | null = null) {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      const current = await healthProfile()
      const base = current ?? emptyProfile()
      const plan = planOfProfile(base)
      const existing = plan.exerciseTags ?? []
      const target = remove ?? editing
      if (target && !existing.some((tag) => tag.id === target.id && tag.name === target.name)) {
        setError(t('training.exerciseEditFailed'))
        return
      }
      const nextName = name.trim()
      if (!remove && (EXERCISE_LIBRARY.some((item) => item.name === nextName)
        || existing.some((tag) => tag.id !== editing?.id && tag.name === nextName))) {
        setError(t('training.exerciseDuplicate'))
        return
      }
      if (!remove && !editing && existing.length >= 500) {
        setError(t('training.exerciseEditFailed'))
        return
      }
      const known = resolveExercise(nextName)
      const next = remove
        ? existing.filter((tag) => tag.id !== remove.id)
        : editing
          ? existing.map((tag) => tag.id === editing.id ? { ...tag, name: nextName } : tag)
          : [...existing, { id: newId(), name: nextName, kind: known.kind, muscle: known.muscle }]
      await saveHealthProfile({ ...base, trainingPlan: { ...plan, exerciseTags: next } }, current?.updatedAt)
      setName('')
      setEditing(null)
      setRemoving(null)
    } catch {
      setError(t('training.exerciseEditFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal size="sm" label={t('training.manageExercises')} onClose={busy ? undefined : onClose}>
      <h2 className="text-base font-medium">{t('training.manageExercises')}</h2>
      <p className="text-sm text-muted">{t('training.exerciseShortcutHelp')}</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {removing ? (
        <div className="space-y-2">
          <p>{t('training.removeExerciseShortcut', { name: removing.name })}</p>
          <button type="button" className={GHOST_BUTTON} disabled={busy} onClick={() => setRemoving(null)}>{t('common.cancel')}</button>
          <button type="button" className={SOLID_BUTTON} disabled={busy} onClick={() => void save(removing)}>{t('common.confirm')}</button>
        </div>
      ) : (
        <>
          <form className="my-3 space-y-2" onSubmit={(event) => { event.preventDefault(); if (name.trim()) void save() }}>
            <label className="block text-sm">{t(editing ? 'training.newExerciseName' : 'training.exerciseName')}
              <input className={INPUT} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} disabled={busy} />
            </label>
            <button type="submit" className={SOLID_BUTTON} disabled={busy || !name.trim()}>{t(editing ? 'common.save' : 'training.addExercise')}</button>
            {editing && <button type="button" className={GHOST_BUTTON} disabled={busy} onClick={() => { setEditing(null); setName('') }}>{t('common.cancel')}</button>}
          </form>
          <ul className="list-none space-y-2 p-0">
            {tags.map((tag) => (
              <li key={tag.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-2">
                <span className="min-w-0 flex-1 break-words">{tag.name}</span>
                <button type="button" className={GHOST_BUTTON} disabled={busy} onClick={() => { setEditing(tag); setName(tag.name); setError('') }}>{t('common.edit')}</button>
                <button type="button" className={GHOST_BUTTON} disabled={busy} onClick={() => { setRemoving(tag); setError('') }}>{t('common.delete')}</button>
              </li>
            ))}
          </ul>
          <button type="button" className={GHOST_BUTTON} disabled={busy} onClick={onClose}>{t('common.confirm')}</button>
        </>
      )}
    </Modal>
  )
}
