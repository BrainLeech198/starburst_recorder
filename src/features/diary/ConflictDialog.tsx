/**
 * 融合导入时列出备份中的每条记录，用户可以逐条选择采用备份还是保留本机。
 *
 * 默认沿用旧行为：冲突保留本机，备份新增项导入。也可搜索、筛选类别，列表分批显示。
 *
 * 列表里只放得下 48 字摘要，长日记根本判断不了，所以每条都能点开「看全文」：
 * 同一个弹窗里换成对照层（宽屏并排两栏，窄屏上下堆叠），相同的字淡化、不同的字加深。
 * 不另叠一层弹窗——两层都会抢 Esc 和 Tab，焦点陷阱也互相打架。
 */
import { GHOST_BUTTON } from '@/shared/ui/buttonStyles'
import { useState } from 'react'
import Modal from '@/shared/ui/Modal'
import { useI18n } from '@/shared/i18n/context'
import type { MessageKey } from '@/shared/i18n/messages/zh'
import { formatStamp } from '@/core/utils/dateKey'
import { conflictKey, diffText } from './diaryMerge'
import type { ConflictKind, DiffSegment, MergeCandidate } from './diaryMerge'

const KIND_LABEL: Record<ConflictKind, MessageKey> = {
  entry: 'data.conflictKindEntry',
  stamp: 'data.conflictKindStamp',
  day: 'data.conflictKindDay',
  preset: 'data.conflictKindPreset',
  schedule: 'data.conflictKindSchedule',
  food: 'data.conflictKindFood',
  meal: 'data.conflictKindMeal',
  intake: 'data.conflictKindIntake',
  sleep: 'data.conflictKindSleep',
  measurement: 'data.conflictKindMeasurement',
  training: 'data.conflictKindTraining',
  profile: 'data.conflictKindProfile',
  finance: 'data.conflictKindFinance',
  chat: 'data.conflictKindChat',
}

/** 对照层里的一栏：谁、什么时候改的、多少字、删没删、全文 */
function DetailSide({
  title,
  at,
  deleted,
  body,
  segments,
  chosen,
  exists,
}: {
  title: string
  at: number
  deleted: boolean
  body: string
  segments: DiffSegment[]
  chosen: boolean
  exists: boolean
}) {
  const { t } = useI18n()
  return (
    <section
      className={`rounded-xl border px-3 py-2 ${chosen ? 'border-brand bg-brand/5' : 'border-line'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-fg">{title}</span>
        {chosen && (
          <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[11px] text-brand">
            {t('data.conflictChosen')}
          </span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-muted">
        {exists ? (
          <>
            <span>{t('data.conflictUpdatedAt', { time: formatStamp(at) })}</span>
            <span>{t('data.conflictChars', { count: body.length })}</span>
            {deleted && <span className="text-danger">{t('data.conflictDeleted')}</span>}
          </>
        ) : (
          <span>{t('data.mergeNoLocal')}</span>
        )}
      </div>
      <div className="mt-2 max-h-[38vh] overflow-y-auto text-sm leading-6 break-words whitespace-pre-wrap">
        {!exists ? (
          <span className="text-muted">{t('data.mergeNoLocal')}</span>
        ) : body.trim() === '' ? (
          <span className="text-muted">{t('data.conflictEmptyText')}</span>
        ) : (
          segments.map((segment, index) => (
            <span key={index} className={segment.same ? 'text-muted' : 'text-fg'}>
              {segment.text}
            </span>
          ))
        )}
      </div>
    </section>
  )
}

export default function ConflictDialog({
  candidates,
  onCancel,
  onDone,
}: {
  candidates: MergeCandidate[]
  onCancel: () => void
  /** 交回不采用备份的项目；其余按备份版本导入 */
  onDone: (excludeIncoming: Set<string>) => void
}) {
  const { t } = useI18n()
  // 保持原有合并默认：冲突保留本机，备份新增项与内容一致项采用备份。
  const [excludeIncoming, setExcludeIncoming] = useState<Set<string>>(
    () => new Set(candidates.filter((item) => !item.defaultIncoming).map((item) => conflictKey(item))),
  )
  /** 正在看全文的那一条；非空时弹窗内容换成对照层 */
  const [detail, setDetail] = useState<MergeCandidate | null>(null)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<ConflictKind | 'all'>('all')
  const [visibleCount, setVisibleCount] = useState(80)

  function toggle(item: MergeCandidate, exclude: boolean) {
    setExcludeIncoming((previous) => {
      const next = new Set(previous)
      if (exclude) next.add(conflictKey(item))
      else next.delete(conflictKey(item))
      return next
    })
  }

  /** 在对照层里直接定夺，选完退回列表 */
  function choose(item: MergeCandidate, exclude: boolean) {
    toggle(item, exclude)
    setDetail(null)
  }

  if (detail) {
    const excluded = excludeIncoming.has(conflictKey(detail))
    const diff = diffText(detail.localBody, detail.incomingBody)
    return (
      <Modal
        size="xl"
        label={detail.label}
        onClose={() => setDetail(null)}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => setDetail(null)}
            className="text-xs text-muted transition-colors hover:text-fg"
          >
            ← {t('data.conflictBack')}
          </button>
          <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted">
            {t(KIND_LABEL[detail.kind])}
          </span>
        </div>
        <div className="mt-1 text-sm font-medium">
          {detail.label || t(KIND_LABEL[detail.kind])}
        </div>
        <p className="mt-1 text-xs text-muted">{t('data.conflictDetailHint')}</p>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <DetailSide
            title={t('data.conflictLocal')}
            at={detail.localAt}
            deleted={detail.localDeleted}
            body={detail.localBody}
            segments={diff.local}
            chosen={detail.localExists && excluded}
            exists={detail.localExists}
          />
          <DetailSide
            title={t('data.conflictIncoming')}
            at={detail.incomingAt}
            deleted={detail.incomingDeleted}
            body={detail.incomingBody}
            segments={diff.incoming}
            chosen={!excluded}
            exists
          />
        </div>

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => choose(detail, true)}
            className={GHOST_BUTTON}
          >
            {detail.localExists ? t('data.conflictKeepLocal') : t('data.mergeSkipIncoming')}
          </button>
          <button
            type="button"
            onClick={() => choose(detail, false)}
            className="rounded-lg border border-brand px-3 py-1.5 text-sm text-brand transition-colors hover:bg-surface-2"
          >
            {detail.localExists ? t('data.conflictUseIncoming') : t('data.mergeImportIncoming')}
          </button>
        </div>
      </Modal>
    )
  }

  const kinds = [...new Set(candidates.map((item) => item.kind))]
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const filtered = candidates.filter((item) => {
    if (kind !== 'all' && item.kind !== kind) return false
    if (!normalizedQuery) return true
    return `${item.label}\n${item.localBody}\n${item.incomingBody}`
      .toLocaleLowerCase()
      .includes(normalizedQuery)
  })
  const visible = filtered.slice(0, visibleCount)
  const excludedCount = excludeIncoming.size
  const importCount = candidates.length - excludedCount

  return (
    <Modal size="xl" label={t('data.mergeReviewTitle', { count: candidates.length })} onClose={onCancel}>
      <div className="text-sm font-medium">{t('data.mergeReviewTitle', { count: candidates.length })}</div>
      <p className="mt-1 text-xs text-muted">{t('data.mergeReviewDesc')}</p>
      <p className="mt-1 text-xs text-muted">
        {t('data.mergeSelectionSummary', { importCount, keepCount: excludedCount })}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setExcludeIncoming(new Set(candidates.map((item) => conflictKey(item))))}
          className="rounded-lg border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:text-fg"
        >
          {t('data.mergeAllKeepLocal')}
        </button>
        <button
          type="button"
          onClick={() => setExcludeIncoming(new Set())}
          className="rounded-lg border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:text-fg"
        >
          {t('data.mergeAllIncoming')}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setVisibleCount(80)
          }}
          placeholder={t('data.mergeSearch')}
          aria-label={t('data.mergeSearch')}
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-fg outline-none focus:border-brand"
        />
        <select
          value={kind}
          onChange={(event) => {
            setKind(event.target.value as ConflictKind | 'all')
            setVisibleCount(80)
          }}
          aria-label={t('data.mergeFilter')}
          className="rounded-lg border border-line bg-surface px-2 py-2 text-xs text-fg"
        >
          <option value="all">{t('data.mergeFilterAll')}</option>
          {kinds.map((item) => (
            <option key={item} value={item}>{t(KIND_LABEL[item])}</option>
          ))}
        </select>
      </div>

      <ul className="mt-3 max-h-[48vh] space-y-2 overflow-y-auto pr-1">
        {visible.map((item) => {
          const key = conflictKey(item)
          const excluded = excludeIncoming.has(key)
          return (
            <li key={key} className="rounded-xl border border-line px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted">
                    {t(KIND_LABEL[item.kind])}
                  </span>
                  <span className="text-xs text-fg">
                    {item.label || t(KIND_LABEL[item.kind])}
                  </span>
                </div>
                {!item.isConflict && item.localExists && (
                  <span className="text-[10px] text-muted">{t('data.mergeNoConflict')}</span>
                )}
                <div className="flex shrink-0 rounded-lg border border-line p-0.5">
                  <button
                    type="button"
                    aria-pressed={item.localExists ? excluded : !excluded}
                    onClick={() => toggle(item, item.localExists)}
                    className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
                      excluded ? 'bg-brand text-on-brand' : 'text-muted hover:text-fg'
                    }`}
                  >
                    {item.localExists ? t('data.conflictLocal') : t('data.mergeImportIncoming')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={item.localExists ? !excluded : excluded}
                    onClick={() => toggle(item, !item.localExists)}
                    className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
                      excluded ? 'text-muted hover:text-fg' : 'bg-brand text-on-brand'
                    }`}
                  >
                    {item.localExists ? t('data.conflictIncoming') : t('data.mergeSkipIncoming')}
                  </button>
                </div>
              </div>
              <dl className="mt-1.5 space-y-0.5 text-xs">
                <div className="flex gap-1.5">
                  <dt className={`shrink-0 ${excluded && item.localExists ? 'text-fg' : 'text-muted'}`}>
                    {t('data.conflictLocal')}
                  </dt>
                  <dd className={`min-w-0 break-all ${excluded && item.localExists ? 'text-fg' : 'text-muted'}`}>
                    {!item.localExists
                      ? t('data.mergeNoLocal')
                      : item.localDeleted
                      ? t('data.conflictDeleted')
                      : item.localText || t('data.conflictEmptyText')}
                  </dd>
                </div>
                <div className="flex gap-1.5">
                  <dt className={`shrink-0 ${excluded ? 'text-muted' : 'text-fg'}`}>
                    {t('data.conflictIncoming')}
                  </dt>
                  <dd className={`min-w-0 break-all ${excluded ? 'text-muted' : 'text-fg'}`}>
                    {item.incomingDeleted
                      ? t('data.conflictDeleted')
                      : item.incomingText || t('data.conflictEmptyText')}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={() => setDetail(item)}
                className="mt-1 text-[11px] text-brand transition-colors hover:underline"
              >
                {t('data.conflictViewFull')} ›
              </button>
            </li>
          )
        })}
        {visible.length === 0 && (
          <li className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-muted">
            {t('data.mergeNoMatches')}
          </li>
        )}
      </ul>

      {filtered.length > visible.length && (
        <button
          type="button"
          onClick={() => setVisibleCount((count) => count + 80)}
          className="mt-2 w-full rounded-lg border border-dashed border-line px-3 py-2 text-xs text-muted hover:border-brand/60 hover:text-brand"
        >
          {t('data.mergeShowMore', { count: filtered.length - visible.length })}
        </button>
      )}

      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className={GHOST_BUTTON}
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          onClick={() => onDone(excludeIncoming)}
          className="rounded-lg border border-brand px-3 py-1.5 text-sm text-brand transition-colors hover:bg-surface-2"
        >
          {t('data.conflictContinue')}
        </button>
      </div>
    </Modal>
  )
}
