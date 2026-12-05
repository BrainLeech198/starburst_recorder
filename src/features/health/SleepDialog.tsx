/**
 * 记一夜睡眠的弹窗：就寝、起床、逐条夜醒、白日小憩、质量 1–5、备注。
 *
 * 归属日期 = 起床那天（dateKey 由外层给定，这里只显示不改）；
 * 时长是派生值，保存时不算、显示时才按跨零点算（sleepMath）。
 * 夜醒逐条记「几点醒 + 这次几分钟」，次数与累计分钟保存时由事件汇总；
 * 旧记录只有次数/分钟时照旧展示，补上具体时间后以新事件为准。
 * 小憩记开始与结束，一天可以记多次，单独汇总，不混进夜间时长。
 * 改动只在点「保存」时落库，跟日记编辑区一个口径。
 */
import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import type { HealthSleep } from '@/core/db/schema'
import { newCode, newId } from '@/core/utils/id'
import { formatDate } from '@/core/utils/dateKey'
import { isConfigured, loadAiConfig } from '@/features/ai/aiConfig'
import { compressImage } from '@/features/ai/aiVision'
import { takeNativePhoto, usesNativeCamera } from '@/platform/camera'
import { useI18n } from '@/shared/i18n/context'
import Modal from '@/shared/ui/Modal'
import ImageSourceDialog from '@/shared/ui/ImageSourceDialog'
import {
  GHOST_BUTTON,
  ROW_DANGER,
  SOLID_BUTTON,
  SOLID_SMALL_BUTTON,
  choiceTile,
} from '@/shared/ui/buttonStyles'
import { Icon } from '@/shared/ui/icons'
import { INPUT } from '@/shared/ui/inputStyles'
import { sleepMinutes, sleepNapStats, sleepParts, sortNaps, sortWakeEvents } from './sleepMath'
import { saveHealthSleep } from './healthRepo'
import { analyzeSleep, type SleepGuess } from './sleepVision'
import { MAX_REFERENCE_IMAGES, addReferenceImage, removeReferenceImage } from './aiImages'

const QUALITIES = [1, 2, 3, 4, 5]
/** 一夜最多记这么多次夜醒，跟导入时的上限保持一致 */
const MAX_WAKE_EVENTS = 20
/** 一天最多记这么多次小憩，跟导入时的上限保持一致 */
const MAX_NAPS = 10

/** 弹窗里的夜醒行：分钟先用字符串收着，允许用户清空重填 */
interface WakeDraft {
  time: string
  minutes: string
}

interface NapDraft {
  start: string
  end: string
}

function isClock(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export default function SleepDialog({
  dateKey,
  sleep,
  onSaved,
  onClose,
}: {
  /** 这一夜的归属日期（起床那天） */
  dateKey: string
  /** 这一夜已有记录时传入，弹窗变成编辑 */
  sleep: HealthSleep | null
  /** 记录写入成功后调用；取消或关闭不会调用 */
  onSaved?: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const [bedtime, setBedtime] = useState(sleep?.bedtime ?? '')
  const [wakeTime, setWakeTime] = useState(sleep?.wakeTime ?? '')
  const [quality, setQuality] = useState<number | null>(sleep?.quality ?? null)
  const [wakeDrafts, setWakeDrafts] = useState<WakeDraft[]>(
    (sleep?.wakeEvents ?? []).map((event) => ({
      time: event.time,
      minutes: String(event.minutes),
    })),
  )
  const [napDrafts, setNapDrafts] = useState<NapDraft[]>(
    (sleep?.naps ?? []).map((nap) => ({ start: nap.start, end: nap.end })),
  )
  const [note, setNote] = useState(sleep?.note ?? '')
  /** 睡眠分期：设备或 AI 识别才有，手记可以都留空 */
  const [deepText, setDeepText] = useState(
    sleep?.deepMinutes === null || sleep?.deepMinutes === undefined
      ? ''
      : String(sleep.deepMinutes),
  )
  const [lightText, setLightText] = useState(
    sleep?.lightMinutes === null || sleep?.lightMinutes === undefined
      ? ''
      : String(sleep.lightMinutes),
  )
  const [remText, setRemText] = useState(
    sleep?.remMinutes === null || sleep?.remMinutes === undefined
      ? ''
      : String(sleep.remMinutes),
  )
  /** AI 帮填：只预填，不改库；截图也只是一次性输入 */
  const [aiText, setAiText] = useState('')
  const [aiImages, setAiImages] = useState<string[]>([])
  const [aiImageSourceOpen, setAiImageSourceOpen] = useState(false)
  const [aiImageBusy, setAiImageBusy] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')
  const [aiDone, setAiDone] = useState(false)
  const [aiWakeCount, setAiWakeCount] = useState<number | null>(null)
  const [aiDate, setAiDate] = useState('')
  const aiFileRef = useRef<HTMLInputElement | null>(null)
  const aiCameraRef = useRef<HTMLInputElement | null>(null)
  const aiReady = isConfigured(loadAiConfig())

  /** 每分钟数留空或不是 0–1440 的整数都算没填好 */
  function wakeMinutesOf(text: string): number | null {
    if (text.trim() === '') return null
    const value = Number(text)
    if (!Number.isInteger(value) || value < 0 || value > 1440) return null
    return value
  }

  /** 分期时长：留空表示没记，非空则必须是 0–1440 的整数 */
  function stageInvalid(text: string): boolean {
    if (text.trim() === '') return false
    const value = Number(text)
    return !Number.isInteger(value) || value < 0 || value > 1440
  }

  function stageValue(text: string): number | null {
    if (text.trim() === '') return null
    const value = Number(text)
    return Number.isInteger(value) && value >= 0 && value <= 1440 ? value : null
  }

  const wakeEvents = wakeDrafts.map((draft) => ({
    time: draft.time,
    minutes: wakeMinutesOf(draft.minutes),
  }))
  const wakeValid = wakeEvents.every((event) => isClock(event.time) && event.minutes !== null)
  const napsValid = napDrafts.every(
    (nap) => isClock(nap.start) && isClock(nap.end) && nap.end > nap.start,
  )

  const stagesInvalid = stageInvalid(deepText) || stageInvalid(lightText) || stageInvalid(remText)
  const valid =
    isClock(bedtime) && isClock(wakeTime) && wakeValid && napsValid && !stagesInvalid
  const parts = valid ? sleepParts(sleepMinutes(bedtime, wakeTime)) : null
  const napStats = napsValid ? sleepNapStats(napDrafts) : null

  /** 旧记录只有次数/分钟、还没有具体时间时，保存时不要把它抹掉 */
  const keepLegacyWake =
    sleep !== null &&
    (sleep.wakeEvents?.length ?? 0) === 0 &&
    (sleep.wakeCount !== null || sleep.wakeMinutes !== null)

  function addWake() {
    if (wakeDrafts.length >= MAX_WAKE_EVENTS) return
    setWakeDrafts((current) => [...current, { time: '', minutes: '0' }])
  }

  function updateWake(index: number, patch: Partial<WakeDraft>) {
    setWakeDrafts((current) =>
      current.map((draft, position) => (position === index ? { ...draft, ...patch } : draft)),
    )
  }

  function removeWake(index: number) {
    setWakeDrafts((current) => current.filter((_, position) => position !== index))
  }

  function addNap() {
    if (napDrafts.length >= MAX_NAPS) return
    setNapDrafts((current) => [...current, { start: '', end: '' }])
  }

  function updateNap(index: number, patch: Partial<NapDraft>) {
    setNapDrafts((current) =>
      current.map((draft, position) => (position === index ? { ...draft, ...patch } : draft)),
    )
  }

  function removeNap(index: number) {
    setNapDrafts((current) => current.filter((_, position) => position !== index))
  }

  /** 把识别结果填进表单：只覆盖读到的字段，空值不抹掉用户已填的内容 */
  function applyGuess(guess: SleepGuess) {
    if (guess.bedtime !== '') setBedtime(guess.bedtime)
    if (guess.wakeTime !== '') setWakeTime(guess.wakeTime)
    if (guess.deepMinutes !== null) setDeepText(String(guess.deepMinutes))
    if (guess.lightMinutes !== null) setLightText(String(guess.lightMinutes))
    if (guess.remMinutes !== null) setRemText(String(guess.remMinutes))
    if (guess.quality !== null) setQuality(guess.quality)
    if (guess.wakeEvents.length > 0) {
      setWakeDrafts(
        guess.wakeEvents.map((event) => ({ time: event.time, minutes: String(event.minutes) })),
      )
    }
    setAiWakeCount(guess.wakeEvents.length === 0 ? guess.wakeCount : null)
    setAiDate(guess.dateKey)
    setAiDone(true)
  }

  /** 一句话 / 多张截图 → 预填；识别失败只提示，不改已有输入 */
  async function fillFromAi() {
    if (!aiReady || aiBusy || aiImageBusy) return
    if (aiText.trim() === '' && aiImages.length === 0) {
      setAiError(t('health.sleepAiNeedInput'))
      return
    }
    setAiBusy(true)
    setAiError('')
    setAiDone(false)
    try {
      const result = await analyzeSleep(loadAiConfig(), {
        phrase: aiText,
        images: aiImages,
      })
      if (!result.ok || !result.guess) {
        setAiError(result.error || t('health.sleepAiFailed'))
        return
      }
      applyGuess(result.guess)
    } catch (error) {
      setAiError((error as Error).message || t('health.sleepAiFailed'))
    } finally {
      setAiBusy(false)
    }
  }

  /** 选取最多三张截图或拍照；图片只随本次请求发送，不落库。 */
  async function addAiFiles(files: File[]) {
    if (files.length === 0) return
    const available = MAX_REFERENCE_IMAGES - aiImages.length
    if (available <= 0) {
      setAiError(t('health.sleepAiImageLimit'))
      return
    }
    const selected = files.slice(0, available)
    setAiImageBusy(true)
    setAiError('')
    try {
      const compressed: string[] = []
      for (const file of selected) compressed.push(await compressImage(file))
      setAiImages((current) => compressed.reduce(addReferenceImage, current))
      if (files.length > selected.length) setAiError(t('health.sleepAiImageLimit'))
    } catch (error) {
      setAiError((error as Error).message || t('health.sleepAiFailed'))
    } finally {
      setAiImageBusy(false)
    }
  }

  async function takeAiPhoto() {
    if (!usesNativeCamera()) {
      aiCameraRef.current?.click()
      return
    }
    const shot = await takeNativePhoto()
    if (shot) void addAiFiles([shot])
  }

  function onAiFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    void addAiFiles(files)
  }

  async function handleSave() {
    if (!valid) return
    const now = Date.now()
    const events = sortWakeEvents(
      wakeEvents.map((event) => ({
        time: event.time,
        minutes: event.minutes ?? 0,
      })),
      bedtime,
    )
    // 有事件就以事件为准；没有事件时只在旧记录上保留原来的汇总
    const wakeCount = events.length > 0 ? events.length : keepLegacyWake ? sleep!.wakeCount : null
    const wakeMinutes =
      events.length > 0
        ? events.reduce((sum, event) => sum + event.minutes, 0)
        : keepLegacyWake
          ? sleep!.wakeMinutes
          : null
    const base = {
      bedtime,
      wakeTime,
      quality,
      deepMinutes: stageValue(deepText),
      lightMinutes: stageValue(lightText),
      remMinutes: stageValue(remText),
      wakeEvents: events,
      naps: sortNaps(napDrafts.map((nap) => ({ start: nap.start, end: nap.end }))),
      wakeCount,
      wakeMinutes,
      note,
    }
    await saveHealthSleep(
      sleep
        ? { ...sleep, ...base }
        : {
            id: newId(),
            code: newCode(),
            dateKey,
            ...base,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          },
    )
    onSaved?.()
    onClose()
  }

  return (
    <Modal
      size="sm"
      label={sleep ? t('health.sleepEditTitle') : t('health.sleepAddTitle')}
      onClose={onClose}
    >
      <h2 className="text-base font-medium">
        {sleep ? t('health.sleepEditTitle') : t('health.sleepAddTitle')}
      </h2>
      <p className="mt-1 text-xs text-muted">
        {t('health.sleepDateHint', { date: formatDate(dateKey, t) })}
      </p>

      {/* AI 帮填：粘贴截图或说一句话；识别结果只预填，核对后再保存 */}
      <div className="mt-3 rounded-xl border border-line bg-surface-2 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium">{t('health.sleepAiTitle')}</span>
          {aiReady ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={aiBusy || aiImageBusy || aiImages.length >= MAX_REFERENCE_IMAGES}
                onClick={() => setAiImageSourceOpen(true)}
                className="sb-pressable inline-flex min-h-8 items-center gap-1 rounded-lg border border-line px-2 text-xs text-muted transition hover:text-fg active:scale-[0.97] disabled:opacity-40"
              >
                <Icon name="image" />
                {aiImageBusy ? t('foods.photoUploading') : t('health.sleepAiPickPhoto')}
              </button>
              <button
                type="button"
                disabled={aiBusy || aiImageBusy}
                onClick={() => void fillFromAi()}
                className={SOLID_SMALL_BUTTON + ' disabled:opacity-40'}
              >
                <Icon name="sparkles" />
                {aiBusy ? t('health.sleepAiBusy') : t('health.sleepAiRun')}
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-muted">{t('health.sleepAiNotConfigured')}</span>
          )}
        </div>

        <textarea
          value={aiText}
          onChange={(event) => setAiText(event.target.value)}
          rows={2}
          disabled={!aiReady}
          placeholder={t('health.sleepAiPhrasePlaceholder')}
          className={INPUT + ' mt-2 w-full resize-none disabled:opacity-40'}
        />

        <input
          ref={aiFileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={onAiFiles}
        />
        <input
          ref={aiCameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={onAiFiles}
        />

        {aiImages.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {aiImages.map((image, index) => (
              <span key={`${index}-${image.slice(-16)}`} className="relative">
                <img src={image} alt="" className="h-12 w-12 rounded-lg object-cover" />
                <button
                  type="button"
                  aria-label={t('health.sleepAiClearPhoto')}
                  title={t('health.sleepAiClearPhoto')}
                  onClick={() => setAiImages((current) => removeReferenceImage(current, index))}
                  className="absolute -right-1.5 -top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-line bg-surface text-[10px] text-muted transition-colors hover:text-danger"
                >
                  ✕
                </button>
              </span>
            ))}
            <span className="text-[11px] tabular-nums text-muted">
              {aiImages.length}/{MAX_REFERENCE_IMAGES}
            </span>
          </div>
        )}

        {aiError !== '' && <p className="m-0 mt-2 text-[11px] text-warning">{aiError}</p>}
        {aiDone && <p className="m-0 mt-2 text-[11px] text-success">{t('health.sleepAiDone')}</p>}
        {aiWakeCount !== null && aiWakeCount > 0 && (
          <p className="m-0 mt-1 text-[11px] text-muted">
            {t('health.sleepAiWakeCountOnly', { n: aiWakeCount })}
          </p>
        )}
        {aiDate !== '' && aiDate !== dateKey && (
          <p className="m-0 mt-1 text-[11px] text-warning">
            {t('health.sleepAiDateMismatch', {
              date: formatDate(aiDate, t),
              current: formatDate(dateKey, t),
            })}
          </p>
        )}

        <p className="m-0 mt-2 text-[11px] text-muted">{t('health.sleepAiHint')}</p>

        {aiImageSourceOpen && (
          <ImageSourceDialog
            onPickFile={() => aiFileRef.current?.click()}
            onTakePhoto={() => void takeAiPhoto()}
            onClose={() => setAiImageSourceOpen(false)}
          />
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-xs text-muted">{t('health.sleepBedtime')}</span>
          <input
            type="time"
            value={bedtime}
            onChange={(event) => setBedtime(event.target.value)}
            className={INPUT + ' mt-1 w-full'}
          />
        </label>
        <label className="block">
          <span className="text-xs text-muted">{t('health.sleepWake')}</span>
          <input
            type="time"
            value={wakeTime}
            onChange={(event) => setWakeTime(event.target.value)}
            className={INPUT + ' mt-1 w-full'}
          />
        </label>
      </div>

      {parts && (
        <p className="mt-2 text-xs text-muted">
          {t('health.sleepDuration', { h: parts.h, m: parts.m })}
        </p>
      )}

      {/* 睡眠分期：设备或 AI 识别才有；留空表示没记，不补 0 */}
      <div className="mt-4 grid grid-cols-3 gap-3">
        <label className="block">
          <span className="flex flex-wrap items-baseline justify-between gap-x-1 text-xs text-muted">
            <span>{t('health.sleepDeep')}</span>
            <span className="whitespace-nowrap text-[10px]">({t('health.trendMinuteUnit')})</span>
          </span>
          <input
            value={deepText}
            inputMode="numeric"
            placeholder="—"
            onChange={(event) => setDeepText(event.target.value)}
            className={INPUT + ' mt-1 w-full tabular-nums'}
          />
        </label>
        <label className="block">
          <span className="flex flex-wrap items-baseline justify-between gap-x-1 text-xs text-muted">
            <span>{t('health.sleepLight')}</span>
            <span className="whitespace-nowrap text-[10px]">({t('health.trendMinuteUnit')})</span>
          </span>
          <input
            value={lightText}
            inputMode="numeric"
            placeholder="—"
            onChange={(event) => setLightText(event.target.value)}
            className={INPUT + ' mt-1 w-full tabular-nums'}
          />
        </label>
        <label className="block">
          <span className="flex flex-wrap items-baseline justify-between gap-x-1 text-xs text-muted">
            <span>{t('health.sleepRem')}</span>
            <span className="whitespace-nowrap text-[10px]">({t('health.trendMinuteUnit')})</span>
          </span>
          <input
            value={remText}
            inputMode="numeric"
            placeholder="—"
            onChange={(event) => setRemText(event.target.value)}
            className={INPUT + ' mt-1 w-full tabular-nums'}
          />
        </label>
      </div>
      <p className="m-0 mt-1 text-[11px] text-muted">{t('health.sleepStageHint')}</p>
      {stagesInvalid && (
        <p className="m-0 mt-1 text-[11px] text-warning">{t('health.sleepStageInvalid')}</p>
      )}

      {/* 夜醒：一次一行，记下几点醒、这次醒了几分钟；只是短暂醒来就填 0 */}
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted">{t('health.sleepWakeEvents')}</span>
          <button
            type="button"
            onClick={addWake}
            disabled={wakeDrafts.length >= MAX_WAKE_EVENTS}
            className={SOLID_SMALL_BUTTON + ' disabled:opacity-40'}
          >
            <Icon name="plus" />
            {t('health.sleepWakeAdd')}
          </button>
        </div>

        {wakeDrafts.length === 0 ? (
          <p className="m-0 mt-2 text-[11px] text-muted">{t('health.sleepWakeEmpty')}</p>
        ) : (
          <>
            <div className="mt-2 grid grid-cols-[1fr_1fr_auto] gap-2 text-[11px] text-muted">
              <span>{t('health.sleepWakeAt')}</span>
              <span>{t('health.sleepWakeDuration')}</span>
              <span className="w-9" />
            </div>
            <ul className="m-0 mt-1 flex list-none flex-col gap-2 p-0">
              {wakeDrafts.map((draft, index) => (
                <li key={index} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                  <input
                    type="time"
                    value={draft.time}
                    aria-label={t('health.sleepWakeAt')}
                    onChange={(event) => updateWake(index, { time: event.target.value })}
                    className={INPUT + ' w-full tabular-nums'}
                  />
                  <input
                    value={draft.minutes}
                    inputMode="numeric"
                    aria-label={t('health.sleepWakeDuration')}
                    onChange={(event) => updateWake(index, { minutes: event.target.value })}
                    className={INPUT + ' w-full tabular-nums'}
                  />
                  <button
                    type="button"
                    aria-label={t('health.sleepWakeRemove')}
                    title={t('health.sleepWakeRemove')}
                    onClick={() => removeWake(index)}
                    className={ROW_DANGER + ' h-9 w-9 px-0 text-base'}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        <p className="m-0 mt-1 text-[11px] text-muted">{t('health.sleepWakeHint')}</p>
        {keepLegacyWake && wakeDrafts.length === 0 && (
          <p className="m-0 mt-1 text-[11px] text-warning">{t('health.sleepWakeLegacy')}</p>
        )}
      </div>

      {/* 白日小憩：一天可以记多次，只记开始与结束，时长自动算，不混进夜间时长 */}
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted">{t('health.sleepNaps')}</span>
          <button
            type="button"
            onClick={addNap}
            disabled={napDrafts.length >= MAX_NAPS}
            className={SOLID_SMALL_BUTTON + ' disabled:opacity-40'}
          >
            <Icon name="plus" />
            {t('health.sleepNapsAdd')}
          </button>
        </div>

        {napDrafts.length === 0 ? (
          <p className="m-0 mt-2 text-[11px] text-muted">{t('health.sleepNapsEmpty')}</p>
        ) : (
          <>
            <div className="mt-2 grid grid-cols-[1fr_1fr_auto] gap-2 text-[11px] text-muted">
              <span>{t('health.sleepNapStart')}</span>
              <span>{t('health.sleepNapEnd')}</span>
              <span className="w-9" />
            </div>
            <ul className="m-0 mt-1 flex list-none flex-col gap-2 p-0">
              {napDrafts.map((draft, index) => (
                <li key={index} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                  <input
                    type="time"
                    value={draft.start}
                    aria-label={t('health.sleepNapStart')}
                    onChange={(event) => updateNap(index, { start: event.target.value })}
                    className={INPUT + ' w-full tabular-nums'}
                  />
                  <input
                    type="time"
                    value={draft.end}
                    aria-label={t('health.sleepNapEnd')}
                    onChange={(event) => updateNap(index, { end: event.target.value })}
                    className={INPUT + ' w-full tabular-nums'}
                  />
                  <button
                    type="button"
                    aria-label={t('health.sleepNapRemove')}
                    title={t('health.sleepNapRemove')}
                    onClick={() => removeNap(index)}
                    className={ROW_DANGER + ' h-9 w-9 px-0 text-base'}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {napStats && napStats.count > 0 && (
          <p className="m-0 mt-1 text-[11px] tabular-nums text-muted">
            {t('health.sleepNapTotal', {
              n: napStats.count,
              h: sleepParts(napStats.minutes).h,
              m: sleepParts(napStats.minutes).m,
            })}
          </p>
        )}
        {!napsValid && (
          <p className="m-0 mt-1 text-[11px] text-warning">{t('health.sleepNapInvalid')}</p>
        )}
        <p className="m-0 mt-1 text-[11px] text-muted">{t('health.sleepNapsHint')}</p>
      </div>

      <div className="mt-4">
        <span className="text-xs text-muted">{t('health.sleepQuality')}</span>
        <div className="mt-1 flex flex-wrap gap-2">
          {QUALITIES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={quality === value}
              onClick={() => setQuality(quality === value ? null : value)}
              className={choiceTile(quality === value, 'h-9 w-9 text-center tabular-nums')}
            >
              {value}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={quality === null}
            onClick={() => setQuality(null)}
            className={choiceTile(quality === null, 'h-9 px-3')}
          >
            {t('health.sleepQualityNone')}
          </button>
        </div>
      </div>

      <label className="mt-4 block">
        <span className="text-xs text-muted">{t('health.sleepNote')}</span>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={2}
          className={INPUT + ' mt-1 w-full resize-none'}
        />
      </label>

      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={GHOST_BUTTON}>
          {t('common.cancel')}
        </button>
        <button
          type="button"
          disabled={!valid}
          onClick={() => void handleSave()}
          className={SOLID_BUTTON + (valid ? '' : ' opacity-40')}
        >
          <Icon name="check" />
          {t('health.sleepSave')}
        </button>
      </div>
    </Modal>
  )
}
