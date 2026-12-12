/**
 * 一次训练的详情：按动作列出每组数字，底部可直接改或删。
 *
 * 格式和助手动作卡、列表摘要共用同一套：力量显示「8 次 × 40 kg」，有氧显示「20 分钟 · 5 km」。
 */
import { useState } from 'react'
import type { HealthTraining } from '@/core/db/schema'
import { useI18n } from '@/shared/i18n/context'
import type { MessageKey } from '@/shared/i18n/messages/zh'
import Modal from '@/shared/ui/Modal'
import { GHOST_BUTTON, ROW_DANGER, SOLID_BUTTON } from '@/shared/ui/buttonStyles'
import { Icon } from '@/shared/ui/icons'
import { INPUT } from '@/shared/ui/inputStyles'
import { formatDate } from '@/core/utils/dateKey'
import { durationOf, formatDuration, formatVolume, summarizeDay, trainingLabel } from './trainingMath'

export default function TrainingDetailDialog({
  training,
  onClose,
  onEdit,
  onDelete,
  onExport,
  onSharePostcard,
  onSaveTemplate,
}: {
  training: HealthTraining
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
  onExport: () => void
  onSharePostcard: () => void
  onSaveTemplate: (name: string) => void
}) {
  const { t } = useI18n()
  const [templateName, setTemplateName] = useState(training.title || training.exercises[0]?.name || '')
  const summary = summarizeDay([training])

  return (
    <Modal size="sm" label={t('training.detailTitle')} onClose={onClose}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="m-0 truncate text-base font-medium text-fg">
            {trainingLabel(training) || t(`training.kind.${training.kind}` as MessageKey)}
          </h2>
          <p className="m-0 mt-0.5 text-xs tabular-nums text-muted">
            {formatDate(training.dateKey, t)} {training.time}
          </p>
        </div>
        <span className="shrink-0 rounded-md border border-line px-1.5 py-0.5 text-[10px] text-muted">
          {t(`training.kind.${training.kind}` as MessageKey)}
        </span>
      </div>

      <p className="m-0 mt-3 text-2xl font-medium tabular-nums text-fg">
        {summary.volumeKg > 0 ? formatVolume(summary.volumeKg) : formatDuration(durationOf(training), t)}
      </p>
      <p className="m-0 mt-1 text-xs tabular-nums text-muted">
        {t('training.totalSets')} {summary.totalSets} · {t('training.totalReps')} {summary.totalReps}
        {' · '}
        {t('training.totalDuration')} {formatDuration(durationOf(training), t)}
        {training.kcalBurned !== null && ` · 🔥${training.kcalBurned}`}
        {training.feeling !== null && ` · ${t('training.feeling')} ${training.feeling}`}
      </p>

      <ul className="m-0 mt-3 list-none space-y-2 p-0">
        {training.exercises.map((exercise) => (
          <li key={exercise.id} className="rounded-xl border border-line bg-surface-2 p-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-sm text-fg">{exercise.name}</span>
              <span className="shrink-0 text-[11px] text-muted">
                {t(`training.muscle.${exercise.muscle}` as MessageKey)}
              </span>
            </div>
            {exercise.sets.length > 0 && (
              <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-xs tabular-nums text-muted">
                {exercise.sets.map((set, index) => (
                  <li key={index}>
                    {set.reps !== null ? `${set.reps} ${t('training.reps')}` : ''}
                    {set.loadMode === 'assisted' && set.weightKg !== null ? ' · ' + t('training.assistanceLabel') + ' ' + set.weightKg : set.weightKg !== null ? ` × ${set.weightKg} ${t('training.weightKg')}` : ''}
                    {set.reps === null && set.weightKg === null ? '—' : ''}
                    {set.rpe !== null ? ` @${set.rpe}` : ''}
                  </li>
                ))}
              </ul>
            )}
            {(exercise.durationMin !== null || exercise.distanceKm !== null) && (
              <p className="m-0 mt-1 text-xs tabular-nums text-muted">
                {exercise.durationMin !== null && formatDuration(exercise.durationMin, t)}
                {exercise.distanceKm !== null && ` · ${exercise.distanceKm} ${t('training.distanceKm')}`}
              </p>
            )}
            {exercise.note !== '' && <p className="m-0 mt-1 text-xs text-muted">{exercise.note}</p>}
          </li>
        ))}
      </ul>

      {training.note !== '' && (
        <p className="m-0 mt-3 text-xs text-fg">{training.note}</p>
      )}

      {(training.exercises.length > 0 || training.durationMin !== null) && (
        <div className="mt-4 rounded-xl border border-line bg-surface-2 p-3">
          <label className="block text-xs text-muted" htmlFor="training-template-name">
            {t('training.template.name')}
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="training-template-name"
              value={templateName}
              maxLength={80}
              onChange={(event) => setTemplateName(event.target.value)}
              className={`${INPUT} min-w-0 flex-1`}
            />
            <button
              type="button"
              disabled={templateName.trim() === ''}
              onClick={() => onSaveTemplate(templateName)}
              className={`${GHOST_BUTTON} disabled:opacity-40`}
            >
              {t('training.template.save')}
            </button>
          </div>
        </div>
      )}

      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={GHOST_BUTTON}>
          {t('common.close')}
        </button>
        <button type="button" onClick={onExport} title={t('records.export')} className={GHOST_BUTTON}>
          JSON
          <span className="sr-only">{t('records.export')}</span>
        </button>
        <button type="button" onClick={onSharePostcard} className={GHOST_BUTTON}>
          <Icon name="share" />
          {t('share.action')}
        </button>
        <button type="button" onClick={onDelete} className={ROW_DANGER}>
          {t('common.delete')}
        </button>
        <button type="button" onClick={onEdit} className={SOLID_BUTTON}>
          <Icon name="edit" />
          {t('training.editTitle')}
        </button>
      </div>
    </Modal>
  )
}
