import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import type { DiaryImage, ScheduleCheckIn } from '@/core/db/schema'
import { formatDate, todayKey } from '@/core/utils/dateKey'
import { useI18n } from '@/shared/i18n/context'
import ImageSourceDialog from '@/shared/ui/ImageSourceDialog'
import Modal from '@/shared/ui/Modal'
import { GHOST_BUTTON, OUTLINE_BUTTON, SOLID_BUTTON } from '@/shared/ui/buttonStyles'
import { Icon } from '@/shared/ui/icons'
import { prepareImages, MAX_IMAGES } from '@/features/diary/imageAssets'

type CheckInDraft = {
  note: string
  photos: DiaryImage[]
  time: string
}

function timeInputValue(recordedAt: number | null): string {
  if (recordedAt === null || !Number.isFinite(recordedAt)) return ''
  const date = new Date(recordedAt)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function timestampForDate(dateKey: string, time: string): number | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null
  const [year, month, day] = dateKey.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const timestamp = new Date(year, month - 1, day, hour, minute).getTime()
  return Number.isFinite(timestamp) ? timestamp : null
}

export default function ScheduleCheckInDialog({
  title,
  dateKey,
  existing,
  history,
  completed,
  onClose,
  onSave,
  onUndo,
}: {
  title: string
  dateKey: string
  existing: ScheduleCheckIn | null
  history: ScheduleCheckIn[]
  completed: boolean
  onClose: () => void
  onSave: (
    dateKey: string,
    note: string,
    photos: DiaryImage[],
    recordedAt: number | null,
    recordCode: string | null,
  ) => Promise<void>
  onUndo: (dateKey: string) => Promise<void>
}) {
  const { t, locale } = useI18n()
  const historyForCurrentDate = history.find((record) => record.dateKey === dateKey) ?? null
  const currentRecord = existing ?? historyForCurrentDate
  const initialRecordedAt = existing ? existing.recordedAt : historyForCurrentDate?.recordedAt ?? null
  const [note, setNote] = useState(existing?.note ?? '')
  const [photos, setPhotos] = useState<DiaryImage[]>(existing?.photos ?? [])
  const [recordTime, setRecordTime] = useState(() => {
    if (initialRecordedAt !== null) return timeInputValue(initialRecordedAt)
    return !completed && dateKey === todayKey() ? timeInputValue(Date.now()) : ''
  })
  const [showHistory, setShowHistory] = useState(false)
  const [editingHistory, setEditingHistory] = useState<ScheduleCheckIn | null>(null)
  const [currentDraft, setCurrentDraft] = useState<CheckInDraft | null>(null)
  const [imageSourceOpen, setImageSourceOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)
  const [error, setError] = useState('')
  const imageInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const timeInputRef = useRef<HTMLInputElement>(null)
  const historyToggleRef = useRef<HTMLButtonElement>(null)
  const timeFormatter = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })

  useEffect(() => {
    if (editingHistory) timeInputRef.current?.focus()
    else if (showHistory) historyToggleRef.current?.focus()
  }, [editingHistory, showHistory])

  async function handleImageFiles(files: File[]) {
    if (files.length === 0 || imageBusy) return
    setImageBusy(true)
    setError('')
    try {
      const room = MAX_IMAGES - photos.length
      if (room <= 0) {
        setError(t('schedule.checkIn.photoLimit'))
        return
      }
      const images = await prepareImages(files.slice(0, room))
      if (files.length > room) setError(t('schedule.checkIn.photoLimit'))
      setPhotos((current) => [...current, ...images].slice(0, MAX_IMAGES))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setImageBusy(false)
    }
  }

  function handleImagePick(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    void handleImageFiles(files)
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      const recordDateKey = editingHistory?.dateKey ?? dateKey
      await onSave(
        recordDateKey,
        note,
        photos,
        timestampForDate(recordDateKey, recordTime),
        activeRecord?.code ?? null,
      )
      if (editingHistory) {
        if (currentDraft) {
          setNote(currentDraft.note)
          setPhotos(currentDraft.photos)
          setRecordTime(currentDraft.time)
        }
        setEditingHistory(null)
        setCurrentDraft(null)
        setShowHistory(true)
      } else {
        onClose()
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('schedule.checkIn.saveFailed'))
    } finally {
      setBusy(false)
    }
  }

  async function undo() {
    setBusy(true)
    setError('')
    try {
      await onUndo(dateKey)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('schedule.checkIn.saveFailed'))
    } finally {
      setBusy(false)
    }
  }

  function editHistoryRecord(record: ScheduleCheckIn) {
    setCurrentDraft({ note, photos, time: recordTime })
    setEditingHistory(record)
    setNote(record.note)
    setPhotos(record.photos)
    setRecordTime(timeInputValue(record.recordedAt))
    setShowHistory(false)
    setError('')
  }

  function returnToSelectedDate() {
    if (currentDraft) {
      setNote(currentDraft.note)
      setPhotos(currentDraft.photos)
      setRecordTime(currentDraft.time)
    }
    setEditingHistory(null)
    setCurrentDraft(null)
    setShowHistory(true)
    setError('')
  }

  const activeDateKey = editingHistory?.dateKey ?? dateKey
  const activeRecord = editingHistory ?? currentRecord
  const label = t(editingHistory ? 'schedule.checkIn.editRecord' : 'schedule.checkIn.title')

  return (
    <>
      <Modal size="sm" label={label} onClose={busy ? undefined : onClose}>
        <div className="text-base font-medium text-fg">{label}</div>
        <div className="mt-1 text-xs text-muted">
          {formatDate(activeDateKey, t)} · {title}
          {activeRecord?.code && <span className="ml-2 font-mono text-[10px]">{activeRecord.code}</span>}
        </div>

        <label className="mt-4 block text-xs font-medium text-muted" htmlFor="schedule-check-in-time">
          {t('schedule.checkIn.recordedTime')}
        </label>
        <div className="mt-1 flex items-center gap-2">
          <input
            ref={timeInputRef}
            id="schedule-check-in-time"
            type="time"
            step={60}
            value={recordTime}
            aria-describedby="schedule-check-in-time-hint"
            onChange={(event) => setRecordTime(event.target.value)}
            disabled={busy}
            className="min-h-10 min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3 text-sm text-fg outline-none focus:border-brand disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => setRecordTime('')}
            disabled={busy || recordTime === ''}
            className="min-h-10 shrink-0 rounded-xl border border-line px-3 text-xs text-muted transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
          >
            {t('schedule.checkIn.clearTime')}
          </button>
        </div>
        <p id="schedule-check-in-time-hint" className="mb-0 mt-1 text-[11px] text-muted">
          {t('schedule.checkIn.timeHint')}
        </p>

        <label className="mt-4 block text-xs font-medium text-muted" htmlFor="schedule-check-in-note">
          {t('schedule.checkIn.noteLabel')}
        </label>
        <textarea
          id="schedule-check-in-note"
          value={note}
          onChange={(event) => setNote(event.target.value.slice(0, 500))}
          disabled={busy}
          rows={4}
          maxLength={500}
          placeholder={t('schedule.checkIn.notePlaceholder')}
          className="mt-1 w-full resize-y rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-fg outline-none focus:border-brand"
        />
        <div className="mt-1 text-right text-[11px] text-muted">{note.length}/500</div>

        {photos.length > 0 && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {photos.map((image, index) => (
              <div key={image.id} className="relative overflow-hidden rounded-xl border border-line bg-surface-2">
                <img src={image.dataUrl} alt={t('schedule.checkIn.photoAlt')} className="aspect-square w-full object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotos((current) => current.filter((_, i) => i !== index))}
                  aria-label={t('schedule.checkIn.removePhoto')}
                  disabled={busy}
                  className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white disabled:opacity-50"
                >
                  <Icon name="close" className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        {photos.length < MAX_IMAGES && (
          <button
            type="button"
            onClick={() => setImageSourceOpen(true)}
            disabled={imageBusy || busy}
            className={`${OUTLINE_BUTTON} mt-3 w-full disabled:opacity-50`}
          >
            <Icon name="image" />
            {imageBusy ? t('schedule.checkIn.photoBusy') : t('schedule.checkIn.addPhoto')}
          </button>
        )}

        {!editingHistory && history.length > 0 && (
          <div className="mt-3">
            <button
              ref={historyToggleRef}
              type="button"
              aria-expanded={showHistory}
              aria-controls={showHistory ? 'schedule-check-in-history' : undefined}
              onClick={() => setShowHistory((current) => !current)}
              disabled={busy}
              className="rounded-lg px-2 py-1 text-sm font-medium text-brand transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {t(showHistory ? 'schedule.checkIn.hideHistory' : 'schedule.checkIn.viewHistory')}
            </button>
            {showHistory && (
              <ol
                id="schedule-check-in-history"
                className="m-0 mt-2 max-h-56 list-none space-y-2 overflow-y-auto rounded-xl border border-line bg-surface p-2"
              >
                {history.map((record) => (
                  <li key={record.dateKey} className="rounded-lg bg-canvas px-3 py-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <time
                        dateTime={record.recordedAt === null ? undefined : new Date(record.recordedAt).toISOString()}
                        className="text-xs font-medium text-fg"
                      >
                        {formatDate(record.dateKey, t)} · {record.recordedAt === null
                          ? t('schedule.checkIn.timeUnavailable')
                          : timeFormatter.format(record.recordedAt)}
                      </time>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[10px] text-muted">{record.code}</span>
                        <button
                          type="button"
                          onClick={() => editHistoryRecord(record)}
                          disabled={busy}
                          aria-label={`${t('common.edit')} ${formatDate(record.dateKey, t)}`}
                          className="rounded-md px-2 py-1 text-xs font-medium text-brand hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
                        >
                          {t('common.edit')}
                        </button>
                      </div>
                    </div>
                    {record.note && <p className="mb-0 mt-1 whitespace-pre-wrap text-xs text-muted">{record.note}</p>}
                    {record.photos.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {record.photos.map((image) => (
                          <img
                            key={image.id}
                            src={image.dataUrl}
                            alt={t('schedule.checkIn.photoAlt')}
                            className="h-16 w-16 rounded-lg object-cover"
                          />
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {error && <p role="alert" className="mb-0 mt-3 text-xs text-danger">{error}</p>}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {editingHistory ? (
            <button type="button" onClick={returnToSelectedDate} disabled={busy} className={`${GHOST_BUTTON} mr-auto`}>
              {t('schedule.checkIn.backToCurrent')}
            </button>
          ) : (
            <>
              {completed && (
                <button type="button" onClick={() => void undo()} disabled={busy} className={`${GHOST_BUTTON} mr-auto text-danger`}>
                  {t('schedule.checkIn.undo')}
                </button>
              )}
              <button type="button" onClick={onClose} disabled={busy} className={GHOST_BUTTON}>
                {t('common.cancel')}
              </button>
            </>
          )}
          <button type="button" onClick={() => void save()} disabled={busy || imageBusy} className={`${SOLID_BUTTON} disabled:opacity-50`}>
            <Icon name="check" />
            {editingHistory || completed ? t('schedule.checkIn.update') : t('schedule.checkIn.complete')}
          </button>
        </div>
      </Modal>

      {imageSourceOpen && (
        <ImageSourceDialog
          onPickFile={() => imageInputRef.current?.click()}
          onTakePhoto={() => cameraInputRef.current?.click()}
          onClose={() => setImageSourceOpen(false)}
        />
      )}
      <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImagePick} />
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleImagePick} />
    </>
  )
}
