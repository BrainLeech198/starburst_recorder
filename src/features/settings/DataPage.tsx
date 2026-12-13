/**
 * 「数据与备份」页：导出、从备份恢复、看到数据落在哪儿。
 *
 * 单独开一页而不是塞进设置页：这三件事都是全局的数据管理，不属于任何单个功能模块，
 * 以后要加「清空数据」「导入旧笔记」也有地方放。
 *
 * 导出有两条路，别混：
 *   - 「导出数据…」是整库备份：ZIP 容器里按日记 / 日程 / 健康 / 训练 / 经济分块，能导入恢复；
 *   - 「挑选记录导出…」只认勾中的几条（四类记录可混选），给 AI 或别人看，
 *     格式可选 Markdown / 纯文本 / JSON。
 *
 * 备份从 v2 起分块：导出时先勾选要带走的块（日记 / 日程 / 健康 / 训练 / 经济），
 * 导入时也先问要合并哪些块——只写勾选的块，没勾的一个字都不动。
 */
import ErrorNote from '@/shared/ui/ErrorNote'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { ChangeEvent, ReactNode, RefObject } from 'react'
import { useLiveQuery } from '@/core/db/live'
import { countRecords } from '@/core/db/store'
import { useToast } from '@/app/providers/ToastProvider'
import { useI18n } from '@/shared/i18n/context'
import type { I18nValue } from '@/shared/i18n/context'
import ConfirmDialog from '@/shared/ui/ConfirmDialog'
import Modal from '@/shared/ui/Modal'
import SettingCard, { SettingBadge, SettingGroup } from '@/shared/ui/SettingCard'
import PageShell from '@/shared/ui/PageShell'
import { OUTLINE_BUTTON, SOLID_BUTTON, SOLID_DANGER, SOLID_WARN, choiceTile } from '@/shared/ui/buttonStyles'
import { Icon } from '@/shared/ui/icons'
import { desktopBridge } from '@/platform/desktop'
import type { DesktopBridge } from '@/platform/desktop'
import { isIosWebApp } from '@/platform/pwa'
import { db } from '@/core/db/db'
import {
  ALL_SECTIONS,
  buildBackup,
  readBackupValue,
  emptyPayload,
  onlySections,
  readBackup,
  sectionSize,
  sectionsOf,
} from '@/features/diary/diaryBackup'
import type { BackupPayload, BackupSection } from '@/features/diary/diaryBackup'
import {
  buildBackupZip,
  buildBackupZipFromJson,
  readBackupZip,
} from '@/features/diary/diaryBackupArchive'
import type { BackupZipFile, BackupZipProgress } from '@/features/diary/diaryBackupArchive'
import { describeSave, saveBinaryStreamFile } from '@/platform/saveFile'
import {
  BACKUP_REMIND_DAYS,
  daysSince,
  formatBackupDate,
  lastBackupAt,
  markBackupDone,
} from './backupReminder'
import {
  loadGlobalImageQuality,
  loadModuleImageQuality,
  saveGlobalImageQuality,
  saveModuleImageQuality,
} from '@/shared/media/imageQuality'
import type {
  ImageModule,
  ImageQuality,
  ModuleImageQuality,
} from '@/shared/media/imageQuality'
import {
  clearDiaryData,
  clearFinanceData,
  clearHealthData,
  exportAllData,
  importBackup,
  importSections,
  replaceSections,
  totals,
  trashDiaryData,
  trashFinanceData,
  trashHealthData,
} from '@/features/diary/diaryRepo'
import type { BackupData, BackupSections, ImportStats, SectionCount } from '@/features/diary/diaryRepo'
import ConflictDialog from '@/features/diary/ConflictDialog'
import {
  conflictKey,
  duplicateFoodNames,
  findMergeCandidates,
  pickChatSessions,
  pickFinance,
  pickHealth,
  pickIncoming,
} from '@/features/diary/diaryMerge'
import type { HealthPart, MergeCandidate } from '@/features/diary/diaryMerge'
import RecordExportDialog from '@/features/records/RecordExportDialog'
import {
  importRecords,
  isRecordsFile,
  readRecordsFile,
  recordsCount,
} from '@/features/records/recordImport'
import { RECORD_KINDS } from '@/features/records/recordExport'
import {
  clearAllChatSessions,
  exportChatSessions,
  flushAssistantChatWrites,
  importChatSessions,
} from '@/features/assistant/assistantChatStore'
import { applyPrefs, exportPrefs, prefsContainSecrets, prefsCount, splitPrefs } from './userPrefs'
import {
  decryptBackupSections,
  decryptPrefSecrets,
  encryptBackupSections,
  encryptPrefSecrets,
  hasEncryptedSecrets,
} from './secretBox'
import SecretDialog from './SecretDialog'

/** 导入方式：融合只补/更新，替换则先把选中的块清空再恢复 */
type ImportMode = 'merge' | 'replace'
type ClearSection = Extract<BackupSection, 'diary' | 'health' | 'finance'>

/** 选好但还没确认的一份备份 */
interface Pending {
  name: string
  /** 旧 JSON 文本；ZIP 直接保留已解析对象，避免再拼大 JSON。 */
  backupText: string
  backupRaw?: unknown
  payload: BackupPayload
  skipped: number
  mode: ImportMode
  /** 文件里实际有内容的块 */
  present: BackupSection[]
  /** 用户勾选要导入的块 */
  selected: Set<BackupSection>
  /** 备份中的每一条记录：冲突、备份新增项和内容相同项都会列出 */
  candidates: MergeCandidate[]
  /** 用户选择保留本机或跳过的项目，导入时从备份里剔除 */
  excludeIncoming: Set<string>
  /** 健康块这次要导入的内容，写入前按逐条选择剔除 */
  health: HealthPart | null
  /** 同名食物检测只需轻量身份字段，避免把带图片的本机健康数据再留一份 */
  localFoods: Array<{ id: string; name: string; deletedAt: number | null }>
  /** 同名不同 id 的食物：会各留一条，确认页提示一下 */
  duplicates: string[]
  stage: 'range' | 'items' | 'confirm'
}

/** 导入之后要给用户看的账 */
interface Report {
  stats: ImportStats
  skipped: number
  mode: ImportMode
  /** AI 对话不在数据库里，单独记一笔 */
  chats?: { added: number; updated: number; skipped: number }
  /** 偏好与助手设置也不在数据库里：写了多少项 */
  prefs?: number
  aiModels?: number
}

type OperationFeedbackKind = 'progress' | 'success' | 'info' | 'error'

interface OperationFeedback {
  kind: OperationFeedbackKind
  message: string
  progress?: number
}

function OperationFeedbackNote({ feedback }: { feedback: OperationFeedback | null }) {
  if (!feedback) return null
  const isError = feedback.kind === 'error'
  const className =
    feedback.kind === 'error'
      ? 'border-danger/35 bg-danger/10 text-danger'
      : feedback.kind === 'success'
        ? 'border-brand/35 bg-brand/10 text-fg'
        : feedback.kind === 'progress'
          ? 'border-brand/30 bg-brand/5 text-muted'
          : 'border-line bg-surface-2 text-muted'
  const icon =
    feedback.kind === 'success' ? '✓' : feedback.kind === 'error' ? '⚠' : feedback.kind === 'progress' ? '…' : 'i'

  return (
    <p
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-atomic="true"
      className={`m-0 mt-2 flex items-start gap-1.5 rounded-lg border px-3 py-2 text-xs leading-relaxed ${className}`}
    >
      <span aria-hidden="true" className="shrink-0">{icon}</span>
      <span className="min-w-0 flex-1">
        {feedback.message}
        {feedback.progress !== undefined && (
          <span
            role="progressbar"
            aria-label={feedback.message}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={feedback.progress}
            className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-2"
          >
            <span
              className="block h-full rounded-full bg-brand motion-safe:transition-[width] motion-safe:duration-200"
              style={{ width: `${feedback.progress}%` }}
            />
          </span>
        )}
      </span>
    </p>
  )
}

/** 「数据在哪」：只有桌面程序里有这一块 */
function DataFolderCard() {
  // 桌面壳的预加载脚本会注入它，浏览器里是 undefined
  const bridge: DesktopBridge | undefined = desktopBridge()
  const { t } = useI18n()
  const [folder, setFolder] = useState('')
  const [dbFile, setDbFile] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!bridge) return
    void bridge.dataPath().then((value) => setFolder(value ?? ''))
    void bridge.db.path().then((value) => setDbFile(value ?? ''))
  }, [bridge])

  if (!bridge) return null
  // 收成一个非 undefined 的常量：闭包里 TS 不认上面那句 if 的判断
  const shell = bridge

  return (
    <SettingCard
      title={t('data.folderTitle')}
      description={t('data.folderDesc')}
      badge={<SettingBadge>{t('data.desktop')}</SettingBadge>}
    >
      <SettingGroup label={t('data.folderGroup')}>
        <p className="text-xs text-muted">{t('data.dataDir')}</p>
        <p className="font-mono text-xs break-all text-fg">{folder || t('data.reading')}</p>
        <p className="mt-2 text-xs text-muted">{t('data.dbFile')}</p>
        <p className="font-mono text-xs break-all text-fg">{dbFile || t('data.reading')}</p>
        <button
          type="button"
          onClick={() => {
            void shell.openDataFolder().then((ok) => setFailed(!ok))
          }}
          className={`${OUTLINE_BUTTON} mt-2`}
        >
          {t('data.openFolder')}
        </button>
        {failed && <ErrorNote>{t('data.openFolderFailed')}</ErrorNote>}
      </SettingGroup>

      <SettingGroup label={t('data.moveGroup')}>
        <p className="text-xs text-muted">{t('data.moveHint')}</p>
      </SettingGroup>
    </SettingCard>
  )
}

/** 旧版 IndexedDB 数据搬过来说过「已搬」的标记：搬完就别再天天提示 */
const LEGACY_FLAG = 'sb_legacy_migrated'

/**
 * 「旧版数据」：桌面从 IndexedDB 换到 SQLite 之后，老数据还在 Chromium 的
 * IndexedDB 里，界面上已经读不到它了。这里给一条手动搬过来的路——
 * 不自动迁移：用户没点确认就一个字也不写。
 */
function LegacyCard() {
  const bridge = desktopBridge()
  const { showToast } = useToast()
  const { t } = useI18n()
  const [legacy, setLegacy] = useState<{ entries: number; stamps: number; days: number } | null>(
    null,
  )
  const [migrated, setMigrated] = useState(() => localStorage.getItem(LEGACY_FLAG) === '1')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!bridge) return
    void Promise.all([db.diaryEntries.count(), db.diaryStamps.count(), db.diaryDays.count()])
      .then(([entries, stamps, days]) => setLegacy({ entries, stamps, days }))
      .catch(() => setLegacy(null))
  }, [bridge])

  // 浏览器里没桥、老数据是当前正在用的数据，都不该出现这张卡
  if (!bridge || !legacy || migrated) return null
  // 老库本来就是空的：没什么可搬的
  if (legacy.entries + legacy.stamps + legacy.days === 0) return null

  async function handleMigrate() {
    setConfirming(false)
    setBusy(true)
    setError('')
    try {
      const [entries, stamps, days, presets] = await Promise.all([
        db.diaryEntries.toArray(),
        db.diaryStamps.toArray(),
        db.diaryDays.toArray(),
        db.diaryPresets.toArray(),
      ])
      const stats = await importBackup({ entries, stamps, days, presets })
      localStorage.setItem(LEGACY_FLAG, '1')
      setMigrated(true)
      showToast({
        message: t('data.migrateDone', {
          entries: stats.entries.total,
          stamps: stats.stamps.total,
          days: stats.days.total,
        }),
      })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SettingCard
        title={t('data.legacyTitle')}
        description={t('data.legacyDesc')}
        badge={<SettingBadge tone="bad">{t('data.legacyBadge')}</SettingBadge>}
      >
        <SettingGroup label={t('data.legacyGroup')}>
          <p className="text-xs text-fg">
            {t('data.legacyCount', {
              entries: legacy.entries,
              stamps: legacy.stamps,
              days: legacy.days,
            })}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirming(true)}
            className={`${OUTLINE_BUTTON} mt-2`}
          >
            <Icon name="import" />
            {busy ? t('data.migrating') : t('data.migrate')}
          </button>
          <p className="mt-2 text-xs text-muted">{t('data.migrateHint')}</p>
          {error !== '' && (
            <p className="mt-2 rounded-lg border border-danger px-3 py-2 text-xs text-danger">
              {error}
            </p>
          )}
        </SettingGroup>
      </SettingCard>

      {confirming && (
        <ConfirmDialog
          title={t('data.migrateConfirmTitle')}
          description={t('data.migrateConfirmBody', {
            entries: legacy.entries,
            stamps: legacy.stamps,
            days: legacy.days,
          })}
          confirmLabel={t('data.migrateConfirm')}
          tone="brand"
          onConfirm={() => void handleMigrate()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  )
}

function formatExportProgress(bytes: number) {
  if (bytes <= 0) return '0 KB'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.floor(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** 一块数据的勾选项：左边方框，右边名字 + 数量 */
function SectionPicker({
  title,
  description,
  payload,
  selected,
  busy = false,
  feedback = null,
  onToggle,
  onCancel,
  onConfirm,
  confirmLabel,
  hint,
  footer,
  returnFocusRef,
}: {
  title: string
  description: string
  payload: BackupPayload
  selected: Set<BackupSection>
  busy?: boolean
  feedback?: OperationFeedback | null
  onToggle: (section: BackupSection) => void
  onCancel: () => void
  onConfirm: () => void
  confirmLabel: string
  hint?: string
  footer?: ReactNode
  returnFocusRef?: RefObject<HTMLElement | null>
}) {
  const { t } = useI18n()
  const rows: { section: BackupSection; label: string; detail: string }[] = [
    {
      section: 'diary',
      label: t('data.sectionDiary'),
      detail: sectionDetail(payload, 'diary', t),
    },
    {
      section: 'schedule',
      label: t('data.sectionSchedule'),
      detail: sectionDetail(payload, 'schedule', t),
    },
    {
      section: 'health',
      label: t('data.sectionHealth'),
      detail: sectionDetail(payload, 'health', t),
    },
    {
      section: 'training',
      label: t('data.sectionTraining'),
      detail: sectionDetail(payload, 'training', t),
    },
    {
      section: 'finance',
      label: t('data.sectionFinance'),
      detail: sectionDetail(payload, 'finance', t),
    },
    {
      section: 'assistant',
      label: t('data.sectionAssistant'),
      detail: sectionDetail(payload, 'assistant', t),
    },
    {
      section: 'prefs',
      label: t('data.sectionPrefs'),
      detail: sectionDetail(payload, 'prefs', t),
    },
    {
      section: 'aiModels',
      label: t('data.sectionAiModels'),
      detail: sectionDetail(payload, 'aiModels', t),
    },
  ]

  return (
    <Modal
      size="sm"
      label={title}
      onClose={busy ? undefined : onCancel}
      returnFocusRef={returnFocusRef}
    >
      <p className="m-0 text-sm text-fg">{title}</p>
      <p className="m-0 mt-1 text-xs text-muted">{description}</p>
      {feedback && <OperationFeedbackNote feedback={feedback} />}

      <div className="mt-3 space-y-2">
        {rows.map((row) => {
          const encrypted = typeof payload.encryptedSections?.[row.section] === 'string'
          const empty = sectionSize(payload, row.section) === 0 && !encrypted
          const checked = selected.has(row.section)
          return (
            <button
              key={row.section}
              type="button"
              role="checkbox"
              aria-checked={checked && !empty}
              disabled={empty || busy}
              onClick={() => onToggle(row.section)}
              className={`flex w-full items-start gap-2 rounded-lg border p-2 text-left transition-colors ${
                empty
                  ? 'cursor-not-allowed border-line opacity-45'
                  : checked
                    ? 'border-brand bg-brand/10'
                    : 'border-line hover:border-brand/60'
              }`}
            >
              <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] leading-none ${
                  checked && !empty ? 'border-brand bg-brand text-on-brand' : 'border-muted'
                }`}
              >
                {checked && !empty ? '✓' : ''}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-fg">{row.label}</span>
                <span className="block text-xs leading-snug text-muted">
                  {empty ? t('data.sectionEmpty') : row.detail}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      {footer}

      {hint && <p className="m-0 mt-2 text-xs text-danger">{hint}</p>}

      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className={`${OUTLINE_BUTTON} flex-1`}>
          {t('common.cancel')}
        </button>
        <button
          type="button"
          disabled={busy || selected.size === 0}
          onClick={onConfirm}
          className={`${SOLID_BUTTON} flex-1`}
        >
          <Icon name="check" />
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

/**
 * 一块备份里都有什么，一句话说清。
 * 勾选面板、确认框都走这里：两处各写一遍字段，加新表时必漏一个。
 */
function sectionDetail(
  payload: BackupPayload,
  section: BackupSection,
  t: I18nValue['t'],
): string {
  if (payload.encryptedSections?.[section]) return t('data.sectionEncrypted')
  if (section === 'diary') {
    return t('data.sectionDiaryDetail', {
      entries: payload.entries.length,
      stamps: payload.stamps.length,
      days: payload.days.length,
      presets: payload.presets.length,
    })
  }
  if (section === 'health') {
    return t('data.sectionHealthDetail', {
      foods: payload.foods.length,
      meals: payload.meals.length,
      intakes: payload.intakes.length,
      sleeps: payload.sleeps.length,
      measurements: payload.measurements?.length ?? 0,
      profile: payload.profile ? t('data.sectionProfileYes') : t('data.sectionProfileNo'),
    })
  }
  if (section === 'schedule') return t('data.sectionScheduleDetail', { count: payload.schedules.length })
  if (section === 'training') return t('data.sectionTrainingDetail', { count: payload.trainings.length })
  if (section === 'assistant') {
    const chats = payload.chats ?? []
    return t('data.sectionAssistantDetail', {
      sessions: chats.length,
      messages: chats.reduce((sum, session) => sum + session.messages.length, 0),
    })
  }
  if (section === 'prefs') {
    return t('data.sectionPrefsDetail', { count: prefsCount(payload.prefs) })
  }
  if (section === 'aiModels') {
    return t('data.sectionAiModelsDetail', { count: prefsCount(payload.aiModels) })
  }
  return t('data.sectionFinanceDetail', { count: payload.finance.length })
}

/** 勾中的几块拼成一句说明，确认框里用 */
function describePayload(
  payload: BackupPayload,
  selected: Set<BackupSection>,
  t: I18nValue['t'],
) {
  return ALL_SECTIONS.filter((section) => selected.has(section)).map((section) =>
    sectionDetail(payload, section, t),
  ).join('；')
}

/** 可以单独覆盖全体设置的三个模块 */
const IMAGE_MODULES: { id: ImageModule; label: 'nav.diary' | 'nav.health' | 'nav.finance' }[] = [
  { id: 'diary', label: 'nav.diary' },
  { id: 'health', label: 'nav.health' },
  { id: 'finance', label: 'nav.finance' },
]

const MODULE_OPTIONS: ModuleImageQuality[] = ['inherit', 'compressed', 'original']

/**
 * 「图片怎么存」：先选全体的压缩 / 原图，再给日记、健康、经济单独覆盖。
 * 照片直接进记录，所以这也决定了备份文件会有多大——原图可能让备份翻好几倍。
 */
function ImageQualityCard() {
  const { t } = useI18n()
  const [quality, setQuality] = useState<ImageQuality>(() => loadGlobalImageQuality())
  const [perModule, setPerModule] = useState<Record<ImageModule, ModuleImageQuality>>(() => ({
    diary: loadModuleImageQuality('diary'),
    health: loadModuleImageQuality('health'),
    finance: loadModuleImageQuality('finance'),
  }))

  const options: { value: ImageQuality; label: string; hint: string }[] = [
    {
      value: 'compressed',
      label: t('data.imageCompressed'),
      hint: t('data.imageCompressedHint'),
    },
    {
      value: 'original',
      label: t('data.imageOriginal'),
      hint: t('data.imageOriginalHint'),
    },
  ]

  const moduleLabel: Record<ModuleImageQuality, string> = {
    inherit: t('data.imageFollowGlobal'),
    compressed: t('data.imageCompressed'),
    original: t('data.imageOriginal'),
  }

  function pickModule(module: ImageModule, value: ModuleImageQuality) {
    setPerModule((current) => ({ ...current, [module]: value }))
    saveModuleImageQuality(module, value)
  }

  return (
    <SettingCard title={t('data.imageTitle')} description={t('data.imageDesc')}>
      <SettingGroup label={t('data.imageGroup')}>
        <div className="grid gap-2 sm:grid-cols-2">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => {
                setQuality(option.value)
                saveGlobalImageQuality(option.value)
              }}
              className={choiceTile(quality === option.value, 'px-3 py-2 text-left')}
            >
              <span className="block text-sm text-fg">{option.label}</span>
              <span className="mt-1 block text-xs text-muted">{option.hint}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">{t('data.imageBackupHint')}</p>
      </SettingGroup>

      <SettingGroup label={t('data.imageModulesGroup')}>
        <div className="space-y-2">
          {IMAGE_MODULES.map((module) => (
            <div
              key={module.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2"
            >
              <span className="text-sm text-fg">{t(module.label)}</span>
              <div className="flex overflow-hidden rounded-lg border border-line">
                {MODULE_OPTIONS.map((value) => {
                  const active = perModule[module.id] === value
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => pickModule(module.id, value)}
                      className={[
                        'px-2.5 py-1.5 text-xs transition-colors',
                        active
                          ? 'bg-brand font-medium text-on-brand'
                          : 'text-muted hover:text-fg',
                      ].join(' ')}
                    >
                      {moduleLabel[value]}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">{t('data.imageModuleHint')}</p>
      </SettingGroup>
    </SettingCard>
  )
}

export default function DataPage() {
  const { showToast } = useToast()
  const { t } = useI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const trayAction = (location.state as { trayAction?: unknown } | null)?.trayAction
  const fileRef = useRef<HTMLInputElement>(null)
  const exportRunningRef = useRef(false)
  const exportButtonRef = useRef<HTMLButtonElement>(null)
  /** 点的是「融合」还是「替换」；文件选择框是同一个，用 ref 带过去 */
  const pickModeRef = useRef<ImportMode>('merge')
  const counts = useLiveQuery(() => totals(), [])
  const [exportData, setExportData] = useState<BackupPayload | null>(null)
  const [exportSelected, setExportSelected] = useState<Set<BackupSection>>(new Set(ALL_SECTIONS))
  const [exportEncryptAiKeys, setExportEncryptAiKeys] = useState(true)
  const [exportEncryptOtherData, setExportEncryptOtherData] = useState(false)
  /** 「挑选记录导出」用的整库数据；非 null 就打开勾选弹窗 */
  const [recordData, setRecordData] = useState<BackupData | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  const [backupFeedback, setBackupFeedback] = useState<OperationFeedback | null>(null)
  const [recordFeedback, setRecordFeedback] = useState<OperationFeedback | null>(null)
  const [importFeedback, setImportFeedback] = useState<OperationFeedback | null>(null)
  const [busy, setBusy] = useState(false)
  /** 正在确认清空哪一块；safe 为 true 表示只放进回收站 */
const [clearing, setClearing] = useState<{ section: ClearSection | 'all'; safe: boolean } | null>(null)
  /** 上次成功导出的时间戳；用来在导出按钮下面提示「多久没备份了」 */
  const [backupAt, setBackupAt] = useState<number | null>(lastBackupAt)
  /** 导出时加密选中的范围，导入时只解锁用户勾选的加密分区。 */
  const [secretMode, setSecretMode] = useState<'encrypt' | 'decrypt' | null>(null)
  /** 分区选择后，选中加密数据或加密 AI 密钥时暂存并询问口令 */
  const pendingImportRef = useRef<Pending | null>(null)

  useEffect(() => {
    if (trayAction !== 'export-backup' && trayAction !== 'import-backup') return
    const targetId = trayAction === 'export-backup' ? 'tray-backup-export' : 'tray-backup-import'
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(targetId)
      if (target) {
        target.scrollIntoView({ block: 'center' })
        if (trayAction === 'export-backup') target.click()
        else target.focus({ preventScroll: true })
      }
      navigate(
        { pathname: location.pathname, search: location.search, hash: location.hash },
        { replace: true, state: null },
      )
    })
    return () => cancelAnimationFrame(frame)
  }, [location.hash, location.pathname, location.search, navigate, trayAction])

  const backupDays = backupAt === null ? null : daysSince(backupAt)
  /** 从没导出过，或者已经到 / 超过提醒天数：用警示色，别让它混在灰字里 */
  const backupOverdue = backupDays === null || backupDays >= BACKUP_REMIND_DAYS
  const backupNote =
    backupAt === null
      ? t('data.backupNever')
      : backupOverdue
        ? t('data.backupOverdue', { days: backupDays ?? 0 })
        : t('data.lastBackup', { date: formatBackupDate(backupAt) })

  const CLEAR_LABEL: Record<ClearSection, string> = {
    diary: t('data.clearDiary'),
    health: t('data.clearHealth'),
    finance: t('data.clearFinance'),
  }
  const SAFE_CLEAR_LABEL: Record<ClearSection, string> = {
    diary: t('data.safeClearDiary'),
    health: t('data.safeClearHealth'),
    finance: t('data.safeClearFinance'),
  }
  const MODULE_LABEL: Record<ClearSection, string> = {
    diary: t('data.moduleDiary'),
    health: t('data.moduleHealth'),
    finance: t('data.moduleFinance'),
  }
  /** 每个模块清空时会碰到哪些内容，确认框里要点名，免得用户以为日程还在 */
  const MODULE_DETAIL: Record<ClearSection, string> = {
    diary: t('data.moduleDetailDiary'),
    health: t('data.moduleDetailHealth'),
    finance: t('data.moduleDetailFinance'),
  }

  async function asPayload(data: BackupData): Promise<BackupPayload> {
    // AI 对话与偏好由各自存储模块导出，不在记录数据库导出里；在备份边界一并带上
    await flushAssistantChatWrites({ allowStorageFailure: true })
    return { ...data, chats: exportChatSessions(), ...splitPrefs(exportPrefs()) }
  }

  function toggleIn(set: Set<BackupSection>, section: BackupSection) {
    const next = new Set(set)
    if (next.has(section)) next.delete(section)
    else next.add(section)
    return next
  }

  async function handleExportStart() {
    setBackupFeedback({ kind: 'progress', message: t('data.exportReading') })
    setBusy(true)
    try {
      const payload = await asPayload(await exportAllData())
      setExportData(payload)
      setExportSelected(new Set(sectionsOf(payload)))
      setExportEncryptAiKeys(prefsContainSecrets(payload.aiModels))
      setExportEncryptOtherData(false)
      setBackupFeedback({ kind: 'info', message: t('data.exportPrepared') })
    } catch (caught) {
      setBackupFeedback({
        kind: 'error',
        message: t('data.exportFailed', {
          detail: caught instanceof Error ? caught.message : String(caught),
        }),
      })
    } finally {
      setBusy(false)
    }
  }

  /**
   * AI 密钥和其他用户数据分别勾选加密；任一项启用时才询问口令。
   * 口令弹窗仍提供明文导出选项，防止忘记口令后丢失备份。
   */
  function handleExportConfirm() {
    if (!exportData || exportSelected.size === 0) return
    const encryptAiKeys =
      exportEncryptAiKeys &&
      exportSelected.has('aiModels') &&
      prefsContainSecrets(exportData.aiModels)
    const encryptOtherData =
      exportEncryptOtherData && [...exportSelected].some((section) => section !== 'aiModels')
    if (encryptAiKeys || encryptOtherData) {
      setSecretMode('encrypt')
      return
    }
    void runExport('')
  }

  async function runExport(passphrase: string) {
    if (!exportData || exportSelected.size === 0 || exportRunningRef.current) return
    exportRunningRef.current = true
    setSecretMode(null)
    setBusy(true)
    setBackupFeedback({ kind: 'progress', message: t('data.exportPreparing') })
    const sections = ALL_SECTIONS.filter((section) => exportSelected.has(section))
    let payload = exportData
    let writtenBytes = 0
    let archiveProgress: BackupZipProgress = { processedBytes: 0, totalBytes: 0 }
    const reportProgress = () => {
      const percent = archiveProgress.totalBytes > 0
        ? Math.min(99, Math.floor((archiveProgress.processedBytes / archiveProgress.totalBytes) * 100))
        : 0
      setBackupFeedback({
        kind: 'progress',
        progress: percent,
        message: t('data.exportWriting', {
          percent,
          size: formatExportProgress(writtenBytes),
        }),
      })
    }
    const onArchiveProgress = (progress: BackupZipProgress) => {
      archiveProgress = progress
      reportProgress()
    }
    const encryptAiKeys =
      exportEncryptAiKeys &&
      exportSelected.has('aiModels') &&
      prefsContainSecrets(exportData.aiModels)
    const encryptOtherData =
      exportEncryptOtherData && sections.some((section) => section !== 'aiModels')
    try {
      // Let the progress note paint before the synchronous ZIP work. iOS sharing must
      // stay in the original click call stack, so it deliberately skips this yield.
      if (!isIosWebApp()) {
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
      }
      if (passphrase && encryptAiKeys) {
        payload = {
          ...exportData,
          aiModels: await encryptPrefSecrets(exportData.aiModels ?? {}, passphrase),
        }
      }
      let file: BackupZipFile
      if (passphrase && encryptOtherData) {
        const legacyFile = buildBackup(payload, t('data.backupFileBase'), sections)
        const encryptedContent = await encryptBackupSections(legacyFile.content, sections, passphrase)
        file = buildBackupZipFromJson(legacyFile.filename, encryptedContent, onArchiveProgress)
      } else {
        file = buildBackupZip(payload, t('data.backupFileBase'), sections, undefined, undefined, onArchiveProgress)
      }
      reportProgress()
      const outcome = await saveBinaryStreamFile(file, (bytes) => {
        writtenBytes = bytes
        reportProgress()
      })
      const detail = t('data.savedSections', {
        detail: describePayload(exportData, exportSelected, t),
      })
      if (outcome.kind === 'canceled') {
        setBackupFeedback({ kind: 'info', message: describeSave(outcome, detail, t) })
        return
      }
      setExportData(null)
      // 只有保存面板没有取消才更新提醒日期。
      markBackupDone()
      setBackupAt(Date.now())
      setBackupFeedback({ kind: 'success', message: describeSave(outcome, detail, t) })
    } catch (caught) {
      setBackupFeedback({
        kind: 'error',
        message: t('data.exportFailed', {
          detail: caught instanceof Error ? caught.message : String(caught),
        }),
      })
    } finally {
      exportRunningRef.current = false
      setBusy(false)
    }
  }

  /** 打开「挑选记录导出」：先取整库，勾选与格式都在弹窗里定 */
  async function handleRecordExportStart() {
    setRecordFeedback({ kind: 'progress', message: t('data.exportReading') })
    setBusy(true)
    try {
      setRecordData(await asPayload(await exportAllData()))
    } catch (caught) {
      setRecordFeedback({
        kind: 'error',
        message: t('data.exportFailed', {
          detail: caught instanceof Error ? caught.message : String(caught),
        }),
      })
    } finally {
      setBusy(false)
    }
  }

  /** 一键清空某一块：先弹确认；safe 只软删进回收站，否则物理删除 */
  async function handleClearConfirm() {
    if (!clearing) return
    const { section, safe } = clearing
    setClearing(null)
    setBusy(true)
    setError('')
    setReport(null)
    try {
      if (section === 'all') {
        await Promise.all([clearDiaryData(), clearHealthData(), clearFinanceData()])
        clearAllChatSessions()
        applyPrefs({}, 'replace')
        showToast({ message: t('data.clearAllDone') })
        return
      }
      if (safe) {
        if (section === 'diary') await trashDiaryData()
        else if (section === 'health') await trashHealthData()
        else await trashFinanceData()
      } else if (section === 'diary') await clearDiaryData()
      else if (section === 'health') await clearHealthData()
      else await clearFinanceData()
      showToast({
        message: t(safe ? 'data.safeClearDone' : 'data.clearDone', {
          module: MODULE_LABEL[section],
        }),
      })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
    }
  }

  /** 选完文件先读一遍、校验一遍，再让用户勾选要导哪几块——不确认就一个字都不写进数据库 */
  async function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // 把 value 清掉，这样同一个文件再选一次也会触发
    event.target.value = ''
    if (!file) {
      setImportFeedback({ kind: 'info', message: t('data.importFileCancelled') })
      return
    }
    setError('')
    setReport(null)
    setImportFeedback({ kind: 'progress', message: t('data.importReading', { name: file.name }) })
    setBusy(true)
    try {
      const signature = new Uint8Array(await file.slice(0, 4).arrayBuffer())
      const isZip =
        file.name.toLowerCase().endsWith('.zip') ||
        (signature[0] === 0x50 && signature[1] === 0x4b && signature[2] === 0x03 && signature[3] === 0x04)
      if (isZip) {
        const result = await readBackupZip(file)
        if (!result.ok) {
          setImportFeedback({ kind: 'error', message: t('data.importArchiveBad') })
          return
        }
        stageImport(
          file.name,
          '',
          result.payload,
          result.skipped,
          result.sections,
          result.backupRaw,
        )
        return
      }
      const text = await file.text()

      // 记录级导出文件（记录页里「导出 / 单条 JSON」产的那种）不走备份流程：
      // 内容本身就是用户挑好的子集，直接按「同 id / 同一天覆盖」并进去
      if (isRecordsFile(text)) {
        const records = readRecordsFile(text)
        if (!records.ok || recordsCount(records.file, RECORD_KINDS) === 0) {
          setImportFeedback({
            kind: 'error',
            message: t(records.ok ? 'records.importNone' : 'records.importBadFile'),
          })
          return
        }
        const done = await importRecords(records.file, RECORD_KINDS)
        const total =
          done.stats.entries.total +
          done.stats.stamps.total +
          done.stats.intakes.total +
          done.stats.trainings.total +
          done.sleeps.total +
          done.weights.total +
          done.stats.finance.total +
          done.stats.foods.total
        const overwritten =
          done.stats.entries.overwritten +
          done.stats.stamps.overwritten +
          done.stats.intakes.overwritten +
          done.stats.trainings.overwritten +
          done.sleeps.overwritten +
          done.weights.overwritten +
          done.stats.finance.overwritten +
          done.stats.foods.overwritten
        setImportFeedback({
          kind: 'success',
          message: t('records.importDone', { total, overwritten }),
        })
        return
      }

      const result = readBackup(text)
      if (!result.ok) {
        setImportFeedback({ kind: 'error', message: result.error })
        return
      }

      // 先选要恢复的分区；只有选中加密的 AI 模型时才询问口令
      stageImport(file.name, text, result.payload, result.skipped, result.sections)
    } catch (caught) {
      setImportFeedback({
        kind: 'error',
        message: t('data.importFailed', {
          detail: caught instanceof Error ? caught.message : String(caught),
        }),
      })
    } finally {
      setBusy(false)
    }
  }

  /** 把一份解析好的备份摆到「挑块」弹窗上；解密与不解密都汇到这儿 */
  function stageImport(
    name: string,
    backupText: string,
    payload: BackupPayload,
    skipped: number,
    present: BackupSection[],
    backupRaw?: unknown,
  ) {
    setImportFeedback({ kind: 'info', message: t('data.importReady', { name }) })
    setPending({
      name,
      backupText,
      ...(backupRaw !== undefined ? { backupRaw } : {}),
      payload,
      skipped,
      mode: pickModeRef.current,
      present,
      selected: new Set(present),
      candidates: [],
      excludeIncoming: new Set(),
      health: null,
      localFoods: [],
      duplicates: [],
      stage: 'range',
    })
  }

  /** 口令弹窗提交：加密导出，或解密导入 */
  async function handleSecretSubmit(passphrase: string) {
    if (secretMode === 'encrypt') {
      await runExport(passphrase)
      return
    }
    if (secretMode !== 'decrypt') return
    const waiting = pendingImportRef.current
    pendingImportRef.current = null
    setSecretMode(null)
    if (!waiting) return

    // 留空或口令错误时，跳过无法解开的用户数据分区；明文分区仍照常导入。
    // AI 密钥单独清空，绝不把 `enc:v1:…` 原样写进本地配置。
    setBusy(true)
    setImportFeedback({ kind: 'progress', message: t('data.importUnlocking') })
    try {
      const encryptedSections = ALL_SECTIONS.filter(
        (section) =>
          section !== 'aiModels' &&
          waiting.selected.has(section) &&
          typeof waiting.payload.encryptedSections?.[section] === 'string',
      )
      const encryptedPayload = Object.fromEntries(
        encryptedSections.map((section) => [section, waiting.payload.encryptedSections?.[section] ?? '']),
      )
      const { unlocked, failed: failedSections } = await decryptBackupSections(
        encryptedPayload,
        passphrase,
      )
      const hasLockedSections = Object.keys(waiting.payload.encryptedSections ?? {}).length > 0
      const unlockedRead = hasLockedSections
        ? waiting.backupRaw !== undefined
          ? readBackupValue(waiting.backupRaw, unlocked)
          : readBackup(waiting.backupText, unlocked)
        : { ok: true, payload: waiting.payload, sections: waiting.present }
      const unlockedPayload = unlockedRead.ok ? unlockedRead.payload : emptyPayload()
      const { prefs: aiModels, failed } = waiting.selected.has('aiModels')
        ? await decryptPrefSecrets(unlockedPayload.aiModels ?? {}, passphrase)
        : { prefs: unlockedPayload.aiModels ?? {}, failed: 0 }
      const selected = new Set(waiting.selected)
      for (const section of encryptedSections) {
        if (!Object.prototype.hasOwnProperty.call(unlocked, section)) selected.delete(section)
      }
      const present = unlockedRead.ok ? unlockedRead.sections : []
      for (const section of selected) {
        if (!present.includes(section)) selected.delete(section)
      }
      const next = {
        ...waiting,
        payload: { ...unlockedPayload, aiModels },
        present,
        selected,
      }
      if (selected.size > 0) {
        setPending(next)
        await continueRangeConfirm(next)
      } else {
        setPending({ ...next, stage: 'range' })
        setImportFeedback({
          kind: 'info',
          message: t('data.importReady', { name: waiting.name }),
        })
      }
      const warnings: string[] = []
      if (failedSections.length > 0) {
        warnings.push(t('data.encryptedSkipped', { count: failedSections.length }))
      }
      if (failed > 0) warnings.push(t('data.secretFailed', { count: failed }))
      if (warnings.length > 0) showToast({ message: warnings.join('；') })
    } catch (caught) {
      setImportFeedback({
        kind: 'error',
        message: t('data.importFailed', {
          detail: caught instanceof Error ? caught.message : String(caught),
        }),
      })
    } finally {
      setBusy(false)
    }
  }

  /** 勾选完要先把勾选的块和本地比一遍，冲突在这一步逐条列出来；替换模式直接进确认 */
  async function handleRangeConfirm() {
    if (!pending || pending.selected.size === 0) return
    const target = pending
    const hasEncryptedData = [...target.selected].some(
      (section) => typeof target.payload.encryptedSections?.[section] === 'string',
    )
    if (
      hasEncryptedData ||
      (target.selected.has('aiModels') && hasEncryptedSecrets(target.payload.aiModels))
    ) {
      pendingImportRef.current = target
      setSecretMode('decrypt')
      return
    }
    await continueRangeConfirm(target)
  }

  async function continueRangeConfirm(target: Pending) {
    const selected = target.selected

    // 替换等于快照恢复：选中的块整体重来，不需要逐条比冲突
    if (target.mode === 'replace') {
      setPending({ ...target, candidates: [], excludeIncoming: new Set(), health: null, localFoods: [], duplicates: [], stage: 'confirm' })
      setImportFeedback({ kind: 'info', message: t('data.importAwaitConfirm') })
      return
    }

    setBusy(true)
    setError('')
    setImportFeedback({ kind: 'progress', message: t('data.importChecking') })
    try {
      const local = await exportAllData()
      const scoped = onlySections(target.payload, ALL_SECTIONS.filter((s) => selected.has(s)))
      const localPayload = await asPayload(local)
      let health: HealthPart | null = null
      if (selected.has('health') || selected.has('training')) {
        health = {
          profile: scoped.profile,
          foods: scoped.foods,
          meals: scoped.meals,
          intakes: scoped.intakes,
          sleeps: scoped.sleeps,
          measurements: scoped.measurements ?? [],
          trainings: scoped.trainings,
        }
      }
      const candidates = findMergeCandidates(scoped, localPayload)
      const excludeIncoming = new Set(
        candidates.filter((item) => !item.defaultIncoming).map((item) => conflictKey(item)),
      )
      const localFoods = local.foods.map(({ id, name, deletedAt }) => ({ id, name, deletedAt }))

      setPending({
        ...target,
        candidates,
        excludeIncoming,
        health,
        localFoods,
        duplicates: health
          ? duplicateFoodNames(pickHealth(health, excludeIncoming), { foods: localFoods })
          : [],
        stage: candidates.length > 0 ? 'items' : 'confirm',
      })
      setImportFeedback({ kind: 'info', message: t('data.importAwaitConfirm') })
    } catch (caught) {
      setImportFeedback({
        kind: 'error',
        message: t('data.importFailed', {
          detail: caught instanceof Error ? caught.message : String(caught),
        }),
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleConfirmImport() {
    if (!pending) return
    const target = pending
    setPending(null)
    setBusy(true)
    setError('')
    setImportFeedback({ kind: 'progress', message: t('data.importPreparing') })
    let snapshotName = ''
    let snapshotReady = false
    try {
      const sections: BackupSections = {}
      if (target.mode === 'replace') {
        // 替换模式整块重来：备份里有什么就写什么，不剔除任何一条
        if (target.selected.has('diary')) {
          sections.diary = {
            entries: target.payload.entries,
            stamps: target.payload.stamps,
            days: target.payload.days,
            presets: target.payload.presets,
          }
        }
        if (target.selected.has('schedule')) {
          sections.schedule = { items: target.payload.schedules }
        }
        if (target.selected.has('health')) {
          sections.health = {
            profile: target.payload.profile,
            foods: target.payload.foods,
            meals: target.payload.meals,
            intakes: target.payload.intakes,
            sleeps: target.payload.sleeps,
            measurements: target.payload.measurements ?? [],
          }
        }
        if (target.selected.has('training')) {
          sections.training = { entries: target.payload.trainings }
        }
        if (target.selected.has('finance')) {
          sections.finance = { entries: target.payload.finance }
        }
      } else {
        if (target.selected.has('diary')) {
          const incoming = pickIncoming(target.payload, target.excludeIncoming)
          sections.diary = {
            entries: incoming.entries,
            stamps: incoming.stamps,
            days: incoming.days,
            presets: incoming.presets,
          }
        }
        if (target.selected.has('schedule')) {
          const incoming = pickIncoming(target.payload, target.excludeIncoming)
          sections.schedule = { items: incoming.schedules }
        }
        if ((target.selected.has('health') || target.selected.has('training')) && target.health) {
          const pickedHealth = pickHealth(target.health, target.excludeIncoming)
          if (target.selected.has('health')) {
            sections.health = {
              profile: pickedHealth.profile,
              foods: pickedHealth.foods,
              meals: pickedHealth.meals,
              intakes: pickedHealth.intakes,
              sleeps: pickedHealth.sleeps,
              measurements: pickedHealth.measurements ?? [],
            }
          }
          if (target.selected.has('training')) {
            sections.training = { entries: pickedHealth.trainings }
          }
        }
        if (target.selected.has('finance')) {
          sections.finance = { entries: pickFinance(target.payload.finance, target.excludeIncoming) }
        }
      }

      // 导入会覆盖一部分内容，先把即将被覆盖的块原样存一份快照，出事还能滚回来。
      // 对应的块本地本来就是空的，就没什么可保护的，跳过。
      const local = await asPayload(await exportAllData())
      const snapshot = onlySections(
        local,
        ALL_SECTIONS.filter((section) => target.selected.has(section)),
      )
      const hasLocal = ALL_SECTIONS.some((section) => sectionSize(snapshot, section) > 0)
      if (hasLocal) {
        setImportFeedback({ kind: 'progress', message: t('data.importSnapshotSaving') })
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
        const file = buildBackupZip(snapshot, t('data.snapshotFileBase'), [...target.selected])
        snapshotName = file.filename
        const outcome = await saveBinaryStreamFile(file)
        // 快照没存下来就别导了：用户选了「要备份」，这个前提没满足
        if (outcome.kind === 'canceled') {
          setPending(target)
          setImportFeedback({ kind: 'info', message: t('data.snapshotCanceled') })
          return
        }
        snapshotReady = true
        setImportFeedback({
          kind: 'info',
          message: t('data.importSnapshotReady', { name: file.filename }),
        })
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
      }

      setImportFeedback({ kind: 'progress', message: t('data.importWriting') })
      const stats =
        target.mode === 'replace'
          ? await replaceSections(sections)
          : await importSections(sections)
      // 对话不在数据库层，等记录写完再单独合并；失败也不会回滚已经导入的记录
      const chats = target.selected.has('assistant')
        ? importChatSessions(
            pickChatSessions(target.payload.chats ?? [], target.excludeIncoming),
            target.mode,
          )
        : undefined
      if (chats) await flushAssistantChatWrites()
      // 偏好同理：数据库那边写完之后才动 localStorage，坏在这一步也不会毁掉记录
      const prefs = target.selected.has('prefs')
        ? applyPrefs(target.payload.prefs ?? {}, target.mode, 'general')
        : undefined
      const aiModels = target.selected.has('aiModels')
        ? applyPrefs(target.payload.aiModels ?? {}, target.mode, 'aiModels')
        : undefined
      setReport({
        stats,
        skipped: target.skipped,
        mode: target.mode,
        ...(chats ? { chats } : {}),
        ...(prefs !== undefined ? { prefs } : {}),
        ...(aiModels !== undefined ? { aiModels } : {}),
      })
      setImportFeedback({
        kind: 'success',
        message: snapshotName
          ? t('data.importCompletedWithSnapshot', { name: snapshotName })
          : t('data.importCompleted'),
      })
    } catch (caught) {
      const detail = caught instanceof Error ? caught.message : String(caught)
      const message =
        snapshotName && !snapshotReady
          ? t('data.importSnapshotFailed', { detail })
          : snapshotReady
            ? t('data.importFailedSnapshot', { name: snapshotName, detail })
            : t('data.importFailed', { detail })
      setImportFeedback({ kind: 'error', message })
    } finally {
      setBusy(false)
    }
  }

  function cancelPendingImport() {
    pendingImportRef.current = null
    setPending(null)
    setImportFeedback({ kind: 'info', message: t('data.importCancelled') })
  }

  const added = (part: SectionCount) => part.total - part.overwritten

  const reportSections = (() => {
    if (!report) return [] as { key: string; text: string }[]
    const rows: { key: string; text: string }[] = []
    const stats = report.stats
    if (
      stats.entries.total +
        stats.stamps.total +
        stats.days.total +
        stats.presets.total +
        stats.schedules.total >
      0
    ) {
      rows.push(
        { key: 'entries', text: t('data.importEntries', { added: added(stats.entries), overwritten: stats.entries.overwritten }) },
        { key: 'stamps', text: t('data.importStamps', { added: added(stats.stamps), overwritten: stats.stamps.overwritten }) },
        { key: 'days', text: t('data.importDays', { added: added(stats.days), overwritten: stats.days.overwritten }) },
        { key: 'presets', text: t('data.importPresets', { added: added(stats.presets), overwritten: stats.presets.overwritten }) },
        { key: 'schedules', text: t('data.importSchedules', { added: added(stats.schedules), overwritten: stats.schedules.overwritten }) },
      )
    }
    if (stats.profile.total > 0) {
      rows.push({
        key: 'profile',
        text:
          report.mode === 'replace'
            ? t('data.replaceProfile')
            : t('data.importProfile', { overwritten: stats.profile.overwritten }),
      })
    }
    if (
      stats.foods.total +
        stats.meals.total +
        stats.intakes.total +
        stats.sleeps.total +
        stats.measurements.total +
        stats.trainings.total >
      0
    ) {
      rows.push(
        { key: 'foods', text: t('data.importFoods', { added: added(stats.foods), overwritten: stats.foods.overwritten }) },
        { key: 'meals', text: t('data.importMeals', { added: added(stats.meals), overwritten: stats.meals.overwritten }) },
        { key: 'intakes', text: t('data.importIntakes', { added: added(stats.intakes), overwritten: stats.intakes.overwritten }) },
      )
      if (stats.sleeps.total > 0) {
        rows.push({ key: 'sleeps', text: t('data.importSleeps', { added: added(stats.sleeps), overwritten: stats.sleeps.overwritten }) })
      }
      if (stats.measurements.total > 0) {
        rows.push({ key: 'measurements', text: t('data.importMeasurements', { added: added(stats.measurements), overwritten: stats.measurements.overwritten }) })
      }
      if (stats.trainings.total > 0) {
        rows.push({ key: 'trainings', text: t('data.importTrainings', { added: added(stats.trainings), overwritten: stats.trainings.overwritten }) })
      }
    }
    if (stats.finance.total > 0) {
      rows.push({
        key: 'finance',
        text: t('data.importFinance', { added: added(stats.finance), overwritten: stats.finance.overwritten }),
      })
    }
    if (report.chats) {
      rows.push({
        key: 'chats',
        text: t('data.importChats', {
          added: report.chats.added,
          updated: report.chats.updated,
          skipped: report.chats.skipped,
        }),
      })
    }
    if (report.prefs !== undefined) {
      rows.push({ key: 'prefs', text: t('data.importPrefs', { count: report.prefs }) })
    }
    if (report.aiModels !== undefined) {
      rows.push({ key: 'aiModels', text: t('data.importAiModels', { count: report.aiModels }) })
    }
    return rows
  })()

  const confirmDescription = pending
    ? pending.mode === 'replace'
      ? `${t('data.replaceConfirmDesc', {
          name: pending.name,
          detail: describePayload(pending.payload, pending.selected, t),
        })}${pending.skipped > 0 ? t('data.confirmImportSkip', { count: pending.skipped }) : ''}`
      : `${t('data.confirmImportSelected', {
          name: pending.name,
          detail: describePayload(pending.payload, pending.selected, t),
        })}${pending.skipped > 0 ? t('data.confirmImportSkip', { count: pending.skipped }) : ''}${
          pending.excludeIncoming.size > 0
            ? t('data.confirmNotImported', { count: pending.excludeIncoming.size })
            : ''
        }${
          pending.duplicates.length > 0
            ? t('data.duplicateFoods', {
                count: pending.duplicates.length,
                names: pending.duplicates.slice(0, 5).join('、'),
              })
            : ''
        }`
    : ''

  return (
    <PageShell title={t('data.title')} description={t('data.description')}>
      <SettingCard title={t('data.statsTitle')}>
        <details>
          <summary className="cursor-pointer text-sm text-muted">{t('data.statsDesc')}</summary>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { key: 'entries', label: t('data.statEntries'), value: counts?.entries ?? 0 },
            { key: 'stamps', label: t('data.statStamps'), value: counts?.stamps ?? 0 },
            { key: 'days', label: t('data.statDays'), value: counts?.days ?? 0 },
            { key: 'presets', label: t('data.statPresets'), value: counts?.presets ?? 0 },
            { key: 'schedules', label: t('data.statSchedules'), value: counts?.schedules ?? 0 },
            { key: 'finance', label: t('data.statFinance'), value: counts?.finance ?? 0 },
            { key: 'foods', label: t('data.statFoods'), value: counts?.foods ?? 0 },
            { key: 'meals', label: t('data.statMeals'), value: counts?.meals ?? 0 },
            { key: 'intakes', label: t('data.statIntakes'), value: counts?.intakes ?? 0 },
            { key: 'sleeps', label: t('data.statSleeps'), value: counts?.sleeps ?? 0 },
            { key: 'measurements', label: t('data.statMeasurements'), value: counts?.measurements ?? 0 },
            { key: 'trainings', label: t('data.statTrainings'), value: counts?.trainings ?? 0 },
            { key: 'weights', label: t('data.statWeights'), value: counts?.weights ?? 0 },
          ].map((stat) => (
            <div
              key={stat.key}
              className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-center"
            >
              <p className="m-0 text-lg font-medium tabular-nums text-fg">{stat.value}</p>
              <p className="m-0 mt-0.5 text-[11px] text-muted">{stat.label}</p>
            </div>
          ))}
          </div>
        </details>
      </SettingCard>

      <SettingCard
        title={t('data.backupTitle')}
        description={t('data.backupDesc')}
        badge={
          <SettingBadge>
            {t('settings.dataCount', {
              total: counts ? countRecords(counts) : 0,
              entries: counts?.entries ?? 0,
            })}
          </SettingBadge>
        }
      >
        <SettingGroup label={t('data.exportGroup')}>
          <button
            id="tray-backup-export"
            ref={exportButtonRef}
            type="button"
            disabled={busy}
            onClick={() => void handleExportStart()}
            className={OUTLINE_BUTTON}
          >
            <Icon name="export" />
            {busy ? t('data.reading') : t('data.export')}
          </button>
          <p className="mt-2 text-xs text-muted">{t('data.exportHint')}</p>
          <OperationFeedbackNote feedback={backupFeedback} />
          <p className={`mt-1 text-xs ${backupOverdue ? 'text-danger' : 'text-muted'}`}>
            {backupNote}
          </p>
        </SettingGroup>

        <SettingGroup label={t('data.pickExportGroup')}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRecordExportStart()}
            className={OUTLINE_BUTTON}
          >
            <Icon name="filter" />
            {busy ? t('data.reading') : t('data.pickExport')}
          </button>
          <p className="mt-2 text-xs text-muted">{t('data.pickExportHint')}</p>
          <OperationFeedbackNote feedback={recordFeedback} />
        </SettingGroup>
      </SettingCard>

      <SettingCard
        title={t('data.restoreTitle')}
        description={t('data.restoreDesc')}
        badge={<SettingBadge>{t('data.restoreBadge')}</SettingBadge>}
      >
        <SettingGroup label={t('data.pickGroup')}>
          <input
            ref={fileRef}
            type="file"
            accept=".zip,application/zip,.json,application/json"
            onChange={(event) => void handlePick(event)}
            className="hidden"
          />
          <div className="flex flex-wrap gap-2">
            <button
              id="tray-backup-import"
              type="button"
              disabled={busy}
              onClick={() => {
                pickModeRef.current = 'merge'
                fileRef.current?.click()
              }}
              className={OUTLINE_BUTTON}
            >
              <Icon name="import" />
              {t('data.importMerge')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                pickModeRef.current = 'replace'
                fileRef.current?.click()
              }}
              className={SOLID_DANGER}
            >
              <Icon name="upload" />
              {t('data.importReplace')}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">{t('data.pickHint')}</p>

          <OperationFeedbackNote feedback={importFeedback} />

          {error !== '' && (
            <p role="alert" aria-live="assertive" className="mt-2 rounded-lg border border-danger px-3 py-2 text-xs text-danger">
              {error}
            </p>
          )}

          {report && (
            <div role="status" aria-live="polite" aria-atomic="true" className="mt-2 rounded-lg border border-brand/35 bg-brand/5 px-3 py-2 text-xs">
              <div className="text-fg">
                {t(report.mode === 'replace' ? 'data.replaceDone' : 'data.importDone')}
              </div>
              <ul className="mt-1 space-y-0.5 text-muted">
                {reportSections.length === 0 && report.skipped === 0 && (
                  <li>{t('data.importNoChanges')}</li>
                )}
                {reportSections.map((row) => (
                  <li key={row.key}>{row.text}</li>
                ))}
                {report.skipped > 0 && (
                  <li className="text-danger">{t('data.importSkipped', { count: report.skipped })}</li>
                )}
                {/* 外观与语言是挂载时读一次的，导入完得重开一次才看得到 */}
                {report.prefs !== undefined && report.prefs > 0 && (
                  <li>{t('data.importPrefsRestart')}</li>
                )}
              </ul>
            </div>
          )}
        </SettingGroup>
      </SettingCard>

      <ImageQualityCard />

      <SettingCard
        title={t('data.clearTitle')}
        description={t('data.clearDesc')}
        badge={<SettingBadge tone="bad">{t('data.clearBadge')}</SettingBadge>}
      >
        <SettingGroup label={t('data.clearSafeGroup')}>
          <div className="flex flex-wrap gap-2">
            {(['diary', 'health', 'finance'] as ClearSection[]).map((section) => (
              <button
                key={section}
                type="button"
                disabled={busy}
                onClick={() => setClearing({ section, safe: true })}
                className={`${SOLID_WARN} disabled:opacity-40`}
              >
                <Icon name="trash" />
                {SAFE_CLEAR_LABEL[section]}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">{t('data.clearSafeHint')}</p>
        </SettingGroup>

        <SettingGroup label={t('data.clearGroup')}>
          <div className="flex flex-wrap gap-2">
            {(['diary', 'health', 'finance'] as ClearSection[]).map((section) => (
              <button
                key={section}
                type="button"
                disabled={busy}
                onClick={() => setClearing({ section, safe: false })}
                className={`${SOLID_DANGER} disabled:opacity-40`}
              >
                <Icon name="trash" />
                {CLEAR_LABEL[section]}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">{t('data.clearHint')}</p>
          <button
            type="button"
            onClick={() => setClearing({ section: 'all', safe: false })}
            className={`${SOLID_DANGER} mt-3 w-full sm:w-auto`}
          >
            <Icon name="trash" />
            {t('data.clearAll')}
          </button>
        </SettingGroup>
      </SettingCard>

      <DataFolderCard />
      <LegacyCard />

      {clearing && (
        <ConfirmDialog
          tone={clearing.safe ? 'warn' : 'danger'}
          title={t(clearing.safe ? 'data.safeClearConfirmTitle' : 'data.clearConfirmTitle', {
            module: clearing.section === 'all' ? t('data.clearAll') : MODULE_LABEL[clearing.section],
          })}
          description={
            clearing.safe
              ? t('data.safeClearConfirmBody')
              : t('data.clearConfirmBody', { detail: clearing.section === 'all' ? t('data.clearAllDetail') : MODULE_DETAIL[clearing.section] })
          }
          confirmLabel={t(clearing.safe ? 'data.safeClearConfirm' : 'data.clearConfirm')}
          onConfirm={() => void handleClearConfirm()}
          onCancel={() => setClearing(null)}
        />
      )}

      {recordData && (
        <RecordExportDialog
          data={recordData}
          onClose={() => setRecordData(null)}
          onResult={(kind, message) => setRecordFeedback({ kind, message })}
        />
      )}

      {exportData && (
        <SectionPicker
          title={t('data.exportRangeTitle')}
          description={t('data.exportRangeDesc')}
          returnFocusRef={exportButtonRef}
          payload={exportData}
          selected={exportSelected}
          busy={busy}
          feedback={backupFeedback}
          onToggle={(section) => setExportSelected(toggleIn(exportSelected, section))}
          onCancel={() => {
            setExportData(null)
            setBackupFeedback({ kind: 'info', message: t('data.exportCancelled') })
          }}
          onConfirm={() => void handleExportConfirm()}
          confirmLabel={t('data.exportRangeConfirm')}
          footer={
            (exportSelected.has('aiModels') && prefsContainSecrets(exportData.aiModels) ||
              [...exportSelected].some((section) => section !== 'aiModels')) && (
              <div className="mt-3 space-y-2 rounded-lg border border-line p-2">
                {exportSelected.has('aiModels') && prefsContainSecrets(exportData.aiModels) && (
                  <label className="flex items-start gap-2 text-xs text-fg">
                    <input
                      type="checkbox"
                      checked={exportEncryptAiKeys}
                      onChange={(event) => setExportEncryptAiKeys(event.target.checked)}
                      className="mt-0.5 accent-brand"
                    />
                    <span>{t('data.encryptAiKeys')}</span>
                  </label>
                )}
                {[...exportSelected].some((section) => section !== 'aiModels') && (
                  <label className="flex items-start gap-2 text-xs text-fg">
                    <input
                      type="checkbox"
                      checked={exportEncryptOtherData}
                      onChange={(event) => setExportEncryptOtherData(event.target.checked)}
                      className="mt-0.5 accent-brand"
                    />
                    <span>{t('data.encryptOtherData')}</span>
                  </label>
                )}
              </div>
            )
          }
          hint={
            exportSelected.has('aiModels') && prefsContainSecrets(exportData.aiModels)
              ? t('data.exportHasKeys')
              : undefined
          }
        />
      )}

      {secretMode && (
        <SecretDialog
          mode={secretMode}
          busy={busy}
          onCancel={() => {
            pendingImportRef.current = null
            setSecretMode(null)
            if (secretMode === 'decrypt') {
              setImportFeedback({ kind: 'info', message: t('data.importUnlockCancelled') })
            } else {
              setBackupFeedback({ kind: 'info', message: t('data.exportCancelled') })
            }
          }}
          onSubmit={(passphrase) => void handleSecretSubmit(passphrase)}
        />
      )}

      {pending && pending.stage === 'range' && (
        <SectionPicker
          title={t('data.importRangeTitle')}
          description={t(
            pending.mode === 'replace' ? 'data.replaceRangeDesc' : 'data.importRangeDesc',
          )}
          payload={pending.payload}
          selected={pending.selected}
          onToggle={(section) => setPending({ ...pending, selected: toggleIn(pending.selected, section) })}
          onCancel={cancelPendingImport}
          onConfirm={() => void handleRangeConfirm()}
          confirmLabel={t('data.importRangeConfirm')}
          hint={pending.selected.size === 0 ? t('data.nothingSelected') : undefined}
        />
      )}

      {pending && pending.stage === 'items' && (
        <ConflictDialog
          candidates={pending.candidates}
          onCancel={cancelPendingImport}
          onDone={(excludeIncoming) =>
            setPending({
              ...pending,
              excludeIncoming,
              duplicates: pending.health
                ? duplicateFoodNames(pickHealth(pending.health, excludeIncoming), {
                    foods: pending.localFoods,
                  })
                : [],
              stage: 'confirm',
            })
          }
        />
      )}

      {pending && pending.stage === 'confirm' && (
        <ConfirmDialog
          title={t(
            pending.mode === 'replace' ? 'data.replaceConfirmTitle' : 'data.confirmImportTitle',
          )}
          description={confirmDescription}
          confirmLabel={t(pending.mode === 'replace' ? 'data.replaceConfirm' : 'data.import')}
          tone={pending.mode === 'replace' ? 'danger' : 'brand'}
          onConfirm={() => void handleConfirmImport()}
          onCancel={cancelPendingImport}
        />
      )}
    </PageShell>
  )
}
