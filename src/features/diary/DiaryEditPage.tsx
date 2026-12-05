import ErrorNote from '@/shared/ui/ErrorNote'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from '@/core/db/live'
import type { DiaryEntry, DiaryImage } from '@/core/db/schema'
import { useToast } from '@/app/providers/ToastProvider'
import { useI18n } from '@/shared/i18n/context'
import ConfirmDialog from '@/shared/ui/ConfirmDialog'
import Dropdown from '@/shared/ui/Dropdown'
import Modal from '@/shared/ui/Modal'
import ToolbarRow from '@/shared/ui/ToolbarRow'
import BackButton from '@/shared/ui/BackButton'
import TagEditor from '@/shared/ui/TagEditor'
import ImageSourceDialog from '@/shared/ui/ImageSourceDialog'
import PhotoPreview from '@/shared/ui/PhotoPreview'
import { BACK_BUTTON, GHOST_BUTTON, OUTLINE_BUTTON, SOLID_BUTTON } from '@/shared/ui/buttonStyles'
import { Icon } from '@/shared/ui/icons'
import {
  createEntry,
  dayInfo,
  entryByCode,
  moveEntries,
  removeEntry,
  restoreEntry,
  setEntryTags,
  setWeather,
  updateContent,
} from './diaryRepo'
import { formatDate, isDateKey, todayKey, weekdayKey } from '@/core/utils/dateKey'
import { isConfigured, loadAiConfig } from '@/features/ai/aiConfig'
import type { AiConfig } from '@/features/ai/aiConfig'
import { parseWeather, weatherIcons, weatherText } from './weather'
import WeatherDialog from './WeatherDialog'
import DatePickerDialog from './DatePickerDialog'
import ImageImportDialog from './ImageImportDialog'
import type { ImportSummary } from './importPages'
import CommonPresetDialog from './CommonPresetDialog'
import { POLISH_SYSTEM_PROMPT, polishDiary } from '@/features/ai/aiPolish'
import { reviseText } from '@/features/ai/aiRevision'
import type { RevisionTurn } from '@/features/ai/aiRevision'
import RevisionChat from '@/features/ai/RevisionChat'
import AiDisclaimer from '@/features/ai/AiDisclaimer'
import { MAX_IMAGES, prepareImages } from './imageAssets'
import SketchDialog from './SketchDialog'
import {
  imageToken,
  insertImageTokens,
  splitImageTokens,
  stripImageTokens,
  usedImageIds,
} from './imageTokens'

/** 弹窗底部的取消按钮：全站弹窗统一的样子 */

/** 从日记列表进编辑页时带过来的草稿：新增 / 图片导入 / AI 整理都走这里 */
interface DraftNav {
  editable?: boolean
  dateKey?: string
  returnToDay?: boolean
  content?: string
  weather?: string
  images?: DiaryImage[]
  tags?: string[]
}

/** 两张图同一批才算没改过：同一个 id 的数据不会变，比 id 顺序就够，别拿几 MB 的 dataURL 去比 */
function sameImages(a: DiaryImage[], b: DiaryImage[]): boolean {
  return a.length === b.length && a.every((image, index) => image.id === b[index].id)
}

/** 标签是短字符串，直接逐项比 */
function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index])
}

/** 自然段开头的两个方格，占两个字宽，同时形成首行缩进两字 */
function ParagraphMarks() {
  return (
    <span aria-hidden="true" className="inline-flex w-[2em] select-none align-[-0.12em]">
      <span className="h-[1em] w-[1em] border-[1.5px] border-ink-muted" />
      <span className="-ml-[1.5px] h-[1em] w-[1em] border-[1.5px] border-ink-muted" />
    </span>
  )
}

/**
 * 正文里的一张图：按存下来的原始比例铺满纸面。
 * 编辑态右上角带一个删除按钮，点它会顺手把正文里的标记也摘掉。
 */
function ImageBlock({
  image,
  onRemove,
}: {
  image: DiaryImage
  onRemove?: () => void
}) {
  const { t } = useI18n()
  return (
    <span className="relative my-2 block">
      <PhotoPreview
        src={image.dataUrl}
        alt=""
        width={image.width}
        height={image.height}
        className="block h-auto w-full rounded-lg border border-binding bg-paper-strong"
        wrapperClassName="w-full"
      />
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          title={t('diaryEdit.removeImage')}
          className="absolute top-1 right-1 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-sm text-white transition-colors hover:bg-black/75"
        >
          <span aria-hidden="true">✕</span>
          <span className="sr-only">{t('diaryEdit.removeImage')}</span>
        </button>
      )}
    </span>
  )
}

export default function DiaryEditPage() {
  const { code } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { t } = useI18n()

  /** /diary/new 没有 :code，等于一份还只在内存里的草稿 */
  const isNew = code === undefined
  const navState = (location.state ?? {}) as DraftNav

  const [editing, setEditing] = useState(isNew || navState.editable === true)
  const [draftDate, setDraftDate] = useState(() =>
    isDateKey(navState.dateKey) ? navState.dateKey : todayKey(),
  )
  /** null = 还没动过，显示磁盘上的内容；一旦输入就变成草稿 */
  const [contentDraft, setContentDraft] = useState<string | null>(null)
  const [weatherDraft, setWeatherDraft] = useState<string | null>(null)
  /** 这一轮里插进来的图：null = 跟磁盘一致；改动后整份替换，不做增量 */
  const [imagesDraft, setImagesDraft] = useState<DiaryImage[] | null>(null)
  /** 标签跟正文一样进草稿，保存时整组写回 */
  const [tagsDraft, setTagsDraft] = useState<string[] | null>(null)
  /** 这一轮里最后一次写盘的内容：用来判断「改了没有」 */
  const [saved, setSaved] = useState<{
    content: string
    weather: string
    images: DiaryImage[]
    tags: string[]
  } | null>(null)
  /** 插图：选来源（相册 / 拍照 / 手绘）→ 读文件 → 转码 → 插标记 */
  const [imageSourceOpen, setImageSourceOpen] = useState(false)
  const [sketchOpen, setSketchOpen] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)

  const [saveOpen, setSaveOpen] = useState(false)
  const [saveAsOpen, setSaveAsOpen] = useState(false)
  /** 另存为是从「离开前保存」弹窗里点的：存完就走，不留在编辑页 */
  const [saveAsLeave, setSaveAsLeave] = useState(false)
  const [migrateOpen, setMigrateOpen] = useState(false)
  const [weatherOpen, setWeatherOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  /** 编辑页里继续补图：先开弹窗选图识别，识别出来的正文接在现有内容末尾 */
  const [appendOpen, setAppendOpen] = useState(false)
  const [appendConfig, setAppendConfig] = useState<AiConfig | null>(null)
  /** 常用人物 / 地名快速插入 */
  const [commonOpen, setCommonOpen] = useState(false)
  /** AI 润色：结果先放在弹窗里，确认后才替换正文 */
  const [polishOpen, setPolishOpen] = useState(false)
  const [polishBusy, setPolishBusy] = useState(false)
  const [polishResult, setPolishResult] = useState('')
  const [polishError, setPolishError] = useState('')
  /** 润色之后接着提要求：第一轮的原文，以及每一轮的要求与结果 */
  const [polishSeed, setPolishSeed] = useState('')
  const [polishTurns, setPolishTurns] = useState<RevisionTurn[]>([])
  const [polishChatBusy, setPolishChatBusy] = useState(false)
  const [polishChatError, setPolishChatError] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const entry = useLiveQuery(async (): Promise<DiaryEntry | null> => {
    if (!code) return null
    return (await entryByCode(code)) ?? null
  }, [code])

  const day = useLiveQuery(async () => {
    if (isNew) return null
    if (!entry) return null
    return (await dayInfo(entry.dateKey)) ?? null
  }, [isNew, entry?.dateKey])

  /** 新草稿落笔那一天已有的天气：先拿来当底，用户改了才算改 */
  const draftDay = useLiveQuery(async () => {
    if (!isNew) return null
    return (await dayInfo(draftDate)) ?? null
  }, [isNew, draftDate])

  const storedContent = isNew ? (navState.content ?? '') : (entry?.content ?? '')
  const storedWeather = isNew ? (navState.weather ?? draftDay?.weather ?? '') : (day?.weather ?? '')
  const storedImages = isNew ? (navState.images ?? []) : (entry?.images ?? [])
  const storedTags = isNew ? (navState.tags ?? []) : (entry?.tags ?? [])
  const baseContent = saved?.content ?? storedContent
  const baseWeather = saved?.weather ?? storedWeather
  const baseImages = saved?.images ?? storedImages
  const baseTags = saved?.tags ?? storedTags
  const value = contentDraft ?? baseContent
  const weatherValue = weatherDraft ?? baseWeather
  const imagesValue = imagesDraft ?? baseImages
  const tagsValue = tagsDraft ?? baseTags

  const shownDate = isNew ? draftDate : (entry?.dateKey ?? draftDate)
  const hasDiskEntry = !isNew && entry != null
  const quickDayDraftDate =
    isNew && navState.returnToDay === true && isDateKey(navState.dateKey)
      ? navState.dateKey
      : null
  const changed =
    value !== baseContent ||
    weatherValue !== baseWeather ||
    !sameImages(imagesValue, baseImages) ||
    !sameTags(tagsValue, baseTags)
  /** 已经落盘的看「改没改」；内存草稿只要有点东西就算没保存 */
  const hasUnsaved = hasDiskEntry
    ? changed
    : isNew &&
      (value.trim() !== '' || weatherValue !== '' || imagesValue.length > 0 || tagsValue.length > 0)

  const bypass = useRef(false)
  const blocker = useBlocker(() => !bypass.current && hasUnsaved)

  /** 离开时用：先把守卫放行，再跳走 */
  function go(path: string, options?: { replace?: boolean; state?: unknown }) {
    bypass.current = true
    if (blocker.state === 'blocked') blocker.reset()
    void navigate(path, options)
  }

  // 路由真的换了（或页面卸载）之后才把守卫恢复回来：
  // 不能提前恢复，否则导航还在路上就被自己拦一次
  useEffect(() => {
    bypass.current = false
  }, [location.key])

  /**
   * 被拦住的那次导航本来要去哪。
   *
   * `blocker.location` 在放行或取消之后会被清空，而「先保存再离开」是先 await 落盘、
   * 再决定去哪，那时它已经没了。所以拦住的那一刻先抄一份到 ref 里。
   */
  const leaveTarget = useRef('')
  useEffect(() => {
    const target = blocker.location
    if (blocker.state !== 'blocked' || !target) return
    leaveTarget.current = target.pathname + target.search + target.hash
  }, [blocker.state, blocker.location])

  /** 去哪：默认回列表，并带上当前这天 */
  function proceedTarget() {
    const target = leaveTarget.current
    if (navState.returnToDay && isDateKey(navState.dateKey)) return `/day/${navState.dateKey}`
    if (target === '' || target.split('?')[0] === '/diary') return `/diary?date=${shownDate}`
    return target
  }

  /**
   * 放行被拦住的那次导航。
   *
   * 用户按的是「返回」时，那次导航是一次 pop：交给 `blocker.proceed()` 原路退回，
   * 历史里不会多出一条。早先这里改写成了 `go(目标路径)`，那是 push——
   * 退回去之后在列表上再按返回，又会弹回这篇日记。
   * 守卫已经自己解开（保存后 hasUnsaved 变 false）时 proceed 用不了，再按目标路径跳。
   */
  function proceedLeave() {
    if (blocker.state === 'blocked') {
      bypass.current = true
      blocker.proceed()
      return
    }
    go(proceedTarget())
  }

  // 关窗口 / 刷新前也拦一下，别让整份草稿悄悄没了
  useEffect(() => {
    if (!hasUnsaved) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [hasUnsaved])

  if (!isNew && entry === undefined) {
    return <p className="p-4 text-sm text-muted">{t('common.reading')}</p>
  }

  if (!isNew && entry === null) {
    return (
      <div className="p-4">
        <Link to="/diary" className="text-sm text-brand">
          {t('diaryEdit.backLink')}
        </Link>
        <p className="mt-4 text-sm text-muted">{t('diaryEdit.notFound')}</p>
      </div>
    )
  }

  const weatherStates = parseWeather(weatherValue)

  /** 把编辑区的内容写回磁盘上这篇日记；首次保存时为新草稿建记录 */
  async function saveExisting() {
    if (!entry) return
    const nextContent = value
    const nextWeather = weatherValue
    await updateContent(entry.id, nextContent, imagesValue)
    await setEntryTags(entry.id, tagsValue)
    if (nextWeather !== (day?.weather ?? '')) await setWeather(entry.dateKey, nextWeather)
    setSaved({ content: nextContent, weather: nextWeather, images: imagesValue, tags: tagsValue })
    showToast({ message: t('diaryEdit.saved') })
  }

  /** 首次保存新日记：落盘后转到正式记录，后续保存就走更新路径 */
  async function saveNew(options: { leaveAfter?: boolean } = {}) {
    if (!isNew || busy) return
    setBusy(true)
    try {
      const created = await createEntry(shownDate)
      await updateContent(created.id, value, imagesValue)
      await setEntryTags(created.id, tagsValue)
      if (weatherValue !== '') await setWeather(shownDate, weatherValue)
      setSaved({ content: value, weather: weatherValue, images: imagesValue, tags: tagsValue })
      showToast({ message: t('diaryEdit.saved') })
      if (options.leaveAfter) {
        proceedLeave()
      } else {
        go(`/diary/${created.code}`, { replace: true, state: { editable: true } })
      }
    } finally {
      setBusy(false)
    }
  }

  /** 另存为：挑一天，新开一条，再把编辑区指过去（不覆盖那天已有的日记） */
  async function saveAs(
    dateKey: string,
    options: { leaveAfter?: boolean; quickDaySave?: boolean } = {},
  ) {
    const { leaveAfter = saveAsLeave, quickDaySave = false } = options
    if (busy) return
    setBusy(true)
    try {
      const created = await createEntry(dateKey)
      await updateContent(created.id, value, imagesValue)
      await setEntryTags(created.id, tagsValue)
      if (weatherValue !== '') await setWeather(dateKey, weatherValue)
      setSaved({ content: value, weather: weatherValue, images: imagesValue, tags: tagsValue })
      showToast({
        message: quickDaySave
          ? t('diaryEdit.saved')
          : t('diaryEdit.savedAs', { date: formatDate(dateKey, t) }),
      })
      if (leaveAfter) {
        const target = proceedTarget()
        if (navState.returnToDay && isDateKey(navState.dateKey)) {
          go(`/day/${navState.dateKey}`)
          return
        }
        const toList = target.split('?')[0] === '/diary'
        go(toList ? `/diary?date=${dateKey}` : target)
      } else {
        go(`/diary/${created.code}`, { replace: true, state: { editable: true } })
      }
    } finally {
      setBusy(false)
    }
  }

  /** 迁移：日记整篇换到另一天；天气按天存，迁移后重新读新那天的 */
  async function migrate(next: string) {
    if (!entry || busy) return
    setBusy(true)
    try {
      const contentDirty = value !== baseContent ? value : null
      await moveEntries([entry.id], next)
      setContentDraft(contentDirty)
      // 天气是按天存的：迁移后天气基线换成新那天的；用户手改过的那份还留着
      setSaved(null)
      setDraftDate(next)
      showToast({
        message: t('diary.moved', {
          target: t('diary.targetDiary', { count: 1 }),
          date: formatDate(next, t),
        }),
      })
    } finally {
      setBusy(false)
    }
  }

  /** 继续导入：先确认模型能看图，再选图；识别完接在正文末尾 */
  function handleAppendPick() {
    const config = loadAiConfig()
    if (config.model.trim() === '') {
      showToast({ message: t('diary.hintNoModelName') })
      return
    }
    if (!isConfigured(config)) {
      showToast({ message: t('diary.hintIncomplete') })
      return
    }
    if (config.vision === 'no') {
      showToast({ message: t('diary.hintNoVision') })
      return
    }
    setAppendConfig(config)
    setAppendOpen(true)
  }

  /** 追加的正文一律接在末尾；失败页的占位也照原样带进来，让用户自己看着删 */
  function handleAppendDone(summary: ImportSummary) {
    setAppendOpen(false)
    const base = value.replace(/\n+$/, '')
    setContentDraft(base === '' ? summary.content : `${base}\n\n${summary.content}`)
    if (weatherValue === '' && summary.weather !== '') setWeatherDraft(summary.weather)
    setEditing(true)
    const others = summary.dateKeys.filter((key) => key !== shownDate)
    if (others.length > 0) {
      showToast({
        message: t('diaryEdit.appendOtherDate', {
          dates: others.map((key) => formatDate(key, t)).join('、'),
        }),
      })
    }
  }

  /** 「常用」里点了个名字：有光标就插在光标处，锁定态先解锁再接在末尾 */
  function insertCommon(name: string) {
    const el = editing ? textareaRef.current : null
    if (el) {
      const start = el.selectionStart ?? value.length
      const end = el.selectionEnd ?? start
      const next = value.slice(0, start) + name + value.slice(end)
      setContentDraft(next)
      requestAnimationFrame(() => {
        el.focus()
        const caret = start + name.length
        el.setSelectionRange(caret, caret)
      })
      return
    }
    const next = value === '' ? name : `${value}${value.endsWith('\n') ? '' : ' '}${name}`
    setContentDraft(next)
    setEditing(true)
  }

  /**
   * 选好的照片：转码（压缩或原图，看设置）后插到光标处。
   * 图片存在记录里，正文只留 [[img:id]] 标记——锁定态渲染成真图。
   */
  async function handleImageFiles(files: File[]) {
    if (files.length === 0 || imageBusy) return
    setImageBusy(true)
    try {
      const prepared = await prepareImages(files)
      const room = MAX_IMAGES - imagesValue.length
      const accepted = prepared.slice(0, Math.max(room, 0))
      if (accepted.length < prepared.length) {
        showToast({ message: t('diaryEdit.imageLimit', { max: MAX_IMAGES }) })
      }
      if (accepted.length === 0) return
      setImagesDraft([...imagesValue, ...accepted])
      const caret = editing ? (textareaRef.current?.selectionStart ?? value.length) : value.length
      const inserted = insertImageTokens(value, caret, accepted.map((image) => image.id))
      setContentDraft(inserted.text)
      setEditing(true)
      requestAnimationFrame(() => {
        const el = textareaRef.current
        if (!el) return
        el.focus()
        el.setSelectionRange(inserted.caret, inserted.caret)
      })
    } catch (error) {
      showToast({ message: error instanceof Error ? error.message : String(error) })
    } finally {
      setImageBusy(false)
    }
  }

  function handleImagePick(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    // 清掉 value：同一个文件再选一次也能触发 change
    event.target.value = ''
    void handleImageFiles(files)
  }

  /** 从这张图删掉：正文里的标记一起摘，免得留下认不出的空标记 */
  function removeImage(id: string) {
    setImagesDraft(imagesValue.filter((image) => image.id !== id))
    if (value.includes(imageToken(id))) {
      setContentDraft(value.split(imageToken(id)).join('').replace(/\n{3,}/g, '\n\n'))
    }
  }

  /**
   * 阅读态把正文摆出来：文字照旧，图片按标记的位置插进去。
   * 正文里没提到的图（比如 AI 润色把标记弄丢了）排在末尾当「附图」，不至于悄悄消失。
   */
  function renderReadBody(): ReactNode[] {
    const blocks: ReactNode[] = []
    const used = new Set(usedImageIds(value))
    value.split('\n').forEach((line, index) => {
      if (line === '') {
        blocks.push(
          <p key={`blank-${index}`} className="m-0">
            &nbsp;
          </p>,
        )
        return
      }
      splitImageTokens(line).forEach((part, partIndex) => {
        if (part.type === 'text') {
          if (part.value.trim() === '') return
          blocks.push(
            <p key={`text-${index}-${partIndex}`} className="m-0 break-words">
              <ParagraphMarks />
              {part.value}
            </p>,
          )
          return
        }
        const image = imagesValue.find((item) => item.id === part.id)
        if (image) blocks.push(<ImageBlock key={`image-${index}-${partIndex}`} image={image} />)
      })
    })
    const leftovers = imagesValue.filter((image) => !used.has(image.id))
    if (leftovers.length > 0) {
      blocks.push(
        <p key="leftover-title" className="mt-3 mb-1 font-hand text-xs text-ink-muted">
          {t('diaryEdit.attachments')}
        </p>,
      )
      for (const image of leftovers) {
        blocks.push(<ImageBlock key={`leftover-${image.id}`} image={image} />)
      }
    }
    return blocks
  }

  /** AI 润色：先检查配置和正文，再把结果放进弹窗等用户确认 */
  async function openPolish() {
    if (value.trim() === '') {
      showToast({ message: t('diaryEdit.polishEmpty') })
      return
    }
    const config = loadAiConfig()
    if (!isConfigured(config)) {
      showToast({ message: t('diaryEdit.polishNoConfig') })
      return
    }
    setPolishResult('')
    setPolishError('')
    // 润色只处理文字：图片标记先摘掉，免得模型把 [[img:...]] 弄丢或改样。
    // 图还留在记录里，润色完会以「附图」的形式排在正文末尾。
    const text = stripImageTokens(value)
    setPolishSeed(text)
    setPolishTurns([])
    setPolishChatError('')
    setPolishOpen(true)
    setPolishBusy(true)
    try {
      const result = await polishDiary(config, text)
      if (!result.ok) {
        setPolishError(t('diaryEdit.polishFailed', { message: result.error }))
        return
      }
      setPolishResult(result.content)
    } finally {
      setPolishBusy(false)
    }
  }

  /** 润色之后继续提要求：每轮都基于弹窗里当前这一版改，确认前不碰正文 */
  async function handlePolishRevise(request: string) {
    const config = loadAiConfig()
    if (!isConfigured(config)) {
      setPolishChatError(t('diaryEdit.polishNoConfig'))
      return
    }
    setPolishChatBusy(true)
    setPolishChatError('')
    const result = await reviseText(
      config,
      {
        systemPrompt: POLISH_SYSTEM_PROMPT,
        seedUser: polishSeed,
        draft: polishResult,
        turns: polishTurns,
        request,
      },
      0.3,
    )
    setPolishChatBusy(false)
    if (!result.ok) {
      setPolishChatError(t('ai.chatFailed', { message: result.error }))
      return
    }
    setPolishTurns([...polishTurns, { request, content: result.content }])
    setPolishResult(result.content)
  }

  function applyPolish() {
    if (polishResult.trim() === '') return
    setContentDraft(polishResult)
    setEditing(true)
    setPolishOpen(false)
    showToast({ message: t('diaryEdit.polishDone') })
  }

  function handleDeleteOrDiscard() {
    setConfirmOpen(false)
    if (hasDiskEntry && entry) {
      const targetId = entry.id
      const dateKey = entry.dateKey
      void (async () => {
        await removeEntry(targetId)
        showToast({
          message: t('diary.deletedOne'),
          actionLabel: t('diary.undo'),
          onAction: () => {
            void restoreEntry(targetId)
          },
        })
        go(`/diary?date=${dateKey}`)
      })()
      return
    }
    const content = value
    const weather = weatherValue
    const images = imagesValue
    const tags = tagsValue
    const dateKey = shownDate
    // 空草稿没有可留的东西，直接走
    if (content.trim() === '' && weather === '' && images.length === 0 && tags.length === 0) {
      go(`/diary?date=${dateKey}`)
      return
    }
    // 草稿没落过盘，删除时要先写一条再标删，回收站里才找得到
    void (async () => {
      const created = await createEntry(dateKey)
      await updateContent(created.id, content, images)
      await setEntryTags(created.id, tags)
      if (weather !== '') await setWeather(dateKey, weather)
      await removeEntry(created.id)
      showToast({
        message: t('diaryEdit.draftTrashed'),
        actionLabel: t('diary.undo'),
        onAction: () => {
          void restoreEntry(created.id)
        },
      })
      go(`/diary?date=${dateKey}`)
    })()
  }

  async function handleSave() {
    if (busy) return
    if (quickDayDraftDate !== null) {
      await saveAs(quickDayDraftDate, { leaveAfter: true, quickDaySave: true })
      return
    }
    if (!hasDiskEntry) {
      await saveNew()
      return
    }
    setBusy(true)
    try {
      await saveExisting()
    } finally {
      setBusy(false)
    }
  }

  async function handleLeaveSave() {
    if (quickDayDraftDate !== null) {
      await saveAs(quickDayDraftDate, { leaveAfter: true, quickDaySave: true })
      return
    }
    if (!hasDiskEntry) {
      await saveNew({ leaveAfter: true })
      return
    }
    if (busy) return
    setBusy(true)
    try {
      await saveExisting()
    } finally {
      setBusy(false)
    }
    proceedLeave()
  }

  return (
    <div className="w-full p-4">
      {/* 顶上一整行都是功能按钮，所以套一层底色跟下面的纸分开 */}
      <ToolbarRow className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* 回上一页：从「全部记录」点进来就回那个列表，从日记首页进来就回首页。
              退无可退（直接打开链接）时兜底回当天列表 */}
          <BackButton
            to={navState.returnToDay && isDateKey(navState.dateKey)
              ? `/day/${navState.dateKey}`
              : `/diary?date=${shownDate}`}
            label={t('diaryEdit.back')}
            className={BACK_BUTTON}
          />
          {/* 编辑区指向哪儿：落盘的显示编号，红=有改动，绿=跟磁盘一致 */}
          <span
            title={
              hasDiskEntry
                ? changed
                  ? t('diaryEdit.statusDirty')
                  : t('diaryEdit.statusSaved')
                : t('diaryEdit.statusUnsaved')
            }
            className={[
              'font-mono text-xs',
              hasDiskEntry && !changed ? 'text-success' : 'text-danger',
            ].join(' ')}
          >
            {hasDiskEntry && entry ? entry.code : t('diaryEdit.unsaved')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 文件级操作收进「文件」：保存/迁移/删除；插入类收进「插入」 */}
          <Dropdown
            label={t('diaryEdit.menuInsert')}
            buttonClassName={OUTLINE_BUTTON}
            items={[
              { label: t('diaryEdit.addImage'), onSelect: () => setImageSourceOpen(true) },
              { label: t('diaryEdit.menuCommon'), onSelect: () => setCommonOpen(true) },
            ]}
          />
          <Dropdown
            label={t('diaryEdit.menuFile')}
            buttonClassName={OUTLINE_BUTTON}
            items={[
              { label: t('diaryEdit.save'), onSelect: () => setSaveOpen(true) },
              {
                label: t('diaryEdit.migrate'),
                onSelect: () => setMigrateOpen(true),
                disabled: !hasDiskEntry,
                title: hasDiskEntry ? t('diaryEdit.migrateHint') : t('diaryEdit.migrateDisabled'),
              },
              {
                label: t('diary.delete'),
                onSelect: () => setConfirmOpen(true),
                danger: true,
              },
            ]}
          />
          <Dropdown
            label={t('diaryEdit.menuTools')}
            buttonClassName={OUTLINE_BUTTON}
            items={[
              { label: t('diaryEdit.imageDiaryRecognition'), onSelect: handleAppendPick },
              { label: t('diaryEdit.polish'), onSelect: () => void openPolish() },
            ]}
          />
          <button
            type="button"
            onClick={() => setEditing((value) => !value)}
            title={editing ? t('diaryEdit.lockHint') : t('diaryEdit.editHint')}
            className={SOLID_BUTTON}
          >
            <Icon name={editing ? 'check' : 'edit'} />
            {editing ? t('diaryEdit.lock') : t('diaryEdit.edit')}
          </button>
        </div>
      </ToolbarRow>

      <div className={editing ? 'paper mt-4' : 'paper paper-locked mt-4'}>
        <span aria-hidden="true" className="paper-binding">
          <span className="paper-hole" />
          <span className="paper-hole" />
          <span className="paper-hole" />
        </span>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center font-hand text-sm">
          <span className="whitespace-nowrap">{formatDate(shownDate, t)}</span>
          <span className="px-2 text-center text-ink-muted">{t(weekdayKey(shownDate))}</span>
          {/* 天气跟正文一样是内容：锁定态只读，不给点 */}
          <button
            type="button"
            onClick={() => setWeatherOpen(true)}
            disabled={!editing}
            title={editing ? t('weather.editHint') : undefined}
            className="sticker justify-self-end text-xs disabled:cursor-default disabled:opacity-60"
          >
            {weatherStates.length > 0
              ? `${weatherIcons(weatherStates)} ${weatherText(weatherStates, t)}`
              : t('weather.pending')}
          </button>
        </div>

        <div className="ruled font-hand mt-4 min-h-[50vh] text-sm">
          {editing ? (
            <>
              <textarea
                ref={textareaRef}
                value={value}
                onChange={(event) => setContentDraft(event.target.value)}
                placeholder={t('diaryEdit.placeholder')}
                rows={16}
                spellCheck={false}
                // field-sizing-content：输入框跟着内容长高，整页滚动，而不是框内自己滚。
                // 框内自己滚有三个毛病：横线格与文字对不上、手机上在框里拖动会"卡住"、
                // 长日记变成两层滚动。rows={16} 留着给不支持的老引擎兜底。
                className="ruled-textarea field-sizing-content block w-full resize-none bg-transparent text-ink outline-none placeholder:text-ink-muted"
              />
              {/* 编辑态正文里显示的是标记，所以图单独列一排缩略图，方便核对和删除 */}
              {imagesValue.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {imagesValue.map((image) => (
                    <span key={image.id} className="relative">
                      <PhotoPreview
                        src={image.dataUrl}
                        alt=""
                        className="h-20 w-20 rounded-lg border border-binding"
                      />
                      <button
                        type="button"
                        onClick={() => removeImage(image.id)}
                        title={t('diaryEdit.removeImage')}
                        className="absolute -top-1.5 -right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-xs text-white transition-colors hover:bg-black/80"
                      >
                        <span aria-hidden="true">✕</span>
                        <span className="sr-only">{t('diaryEdit.removeImage')}</span>
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </>
          ) : value.trim() === '' && imagesValue.length === 0 ? (
            <p className="m-0 text-ink-muted">{t('diaryEdit.placeholder')}</p>
          ) : (
            renderReadBody()
          )}
        </div>
      </div>

      {/* 标签：编辑态可增删，阅读态点一下就去搜索页按这个标签筛 */}
      <section className="mt-3">
        <div className="mb-1.5 text-[11px] text-muted">{t('tag.title')}</div>
        {editing ? (
          <TagEditor tags={tagsValue} onChange={setTagsDraft} />
        ) : tagsValue.length > 0 ? (
          <TagEditor
            tags={tagsValue}
            onTagClick={
              hasUnsaved ? undefined : (tag) => navigate(`/search?q=${encodeURIComponent('#' + tag)}`)
            }
          />
        ) : null}
      </section>

      {saveOpen && (
        <Modal size="xs" label={t('diaryEdit.saveTitle')} onClose={() => setSaveOpen(false)}>
          <div className="text-sm font-medium">{t('diaryEdit.saveTitle')}</div>
          <p className="mt-2 text-xs text-muted">
            {quickDayDraftDate !== null
              ? t('diaryEdit.quickDayHint')
              : hasDiskEntry
                ? t('diaryEdit.saveHint')
                : t('diaryEdit.neverSaved')}
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={(!hasDiskEntry && !hasUnsaved) || busy}
              onClick={() => {
                setSaveOpen(false)
                if (quickDayDraftDate !== null) {
                  void saveAs(quickDayDraftDate, { leaveAfter: true, quickDaySave: true })
                } else void handleSave()
              }}
              className={`${SOLID_BUTTON} w-full disabled:opacity-40`}
            >
              <Icon name="check" />
              {t(quickDayDraftDate !== null ? 'diaryEdit.quickDaySave' : 'diaryEdit.save')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setSaveOpen(false)
                setSaveAsLeave(false)
                setSaveAsOpen(true)
              }}
              className={`${OUTLINE_BUTTON} w-full disabled:opacity-40`}
            >
              {t('diaryEdit.saveAs')}
            </button>
            <button type="button" onClick={() => setSaveOpen(false)} className={GHOST_BUTTON}>
              {t('common.cancel')}
            </button>
          </div>
        </Modal>
      )}

      {blocker.state === 'blocked' && !saveAsOpen && (
        <Modal size="xs" label={t('diaryEdit.leaveTitle')} onClose={() => blocker.reset()}>
          <div className="text-sm font-medium">{t('diaryEdit.leaveTitle')}</div>
          <p className="mt-2 text-xs text-muted">{t('diaryEdit.leaveBody')}</p>
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={(!hasDiskEntry && quickDayDraftDate === null && !hasUnsaved) || busy}
              onClick={() => void handleLeaveSave()}
              className={`${SOLID_BUTTON} w-full disabled:opacity-40`}
            >
              <Icon name="check" />
              {t(quickDayDraftDate !== null ? 'diaryEdit.quickDaySave' : 'diaryEdit.save')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setSaveAsLeave(true)
                setSaveAsOpen(true)
              }}
              className={`${OUTLINE_BUTTON} w-full disabled:opacity-40`}
            >
              {t('diaryEdit.saveAs')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={proceedLeave}
              className="w-full rounded-lg border border-danger px-3 py-1.5 text-sm text-danger transition-colors hover:opacity-80 disabled:opacity-40"
            >
              {t('diaryEdit.discard')}
            </button>
            <button type="button" onClick={() => blocker.reset()} className={GHOST_BUTTON}>
              {t('common.cancel')}
            </button>
          </div>
        </Modal>
      )}

      {saveAsOpen && (
        <DatePickerDialog
          value={shownDate}
          onConfirm={(next) => {
            setSaveAsOpen(false)
            void saveAs(next)
          }}
          onCancel={() => setSaveAsOpen(false)}
        />
      )}

      {migrateOpen && (
        <DatePickerDialog
          value={shownDate}
          onConfirm={(next) => {
            setMigrateOpen(false)
            if (next !== shownDate) void migrate(next)
          }}
          onCancel={() => setMigrateOpen(false)}
        />
      )}

      {confirmOpen && (
        <ConfirmDialog
          title={hasDiskEntry ? t('diary.deleteThisTitle') : t('diaryEdit.discardDraftTitle')}
          description={hasDiskEntry ? t('diary.deleteThisBody') : t('diaryEdit.discardDraftBody')}
          confirmLabel={hasDiskEntry ? t('diary.delete') : t('diaryEdit.deleteDraft')}
          onConfirm={handleDeleteOrDiscard}
          onCancel={() => setConfirmOpen(false)}
        />
      )}

      {weatherOpen && (
        <WeatherDialog
          dateKey={shownDate}
          value={weatherValue}
          onConfirm={(next) => {
            setWeatherDraft(next)
            setWeatherOpen(false)
          }}
          onCancel={() => setWeatherOpen(false)}
        />
      )}

      {appendOpen && appendConfig && (
        <ImageImportDialog
          config={appendConfig}
          onDone={handleAppendDone}
          onCancel={() => setAppendOpen(false)}
        />
      )}

      {commonOpen && (
        <CommonPresetDialog onInsert={insertCommon} onClose={() => setCommonOpen(false)} />
      )}

      {polishOpen && (
        <Modal size="sm" label={t('diaryEdit.polishTitle')} onClose={() => setPolishOpen(false)}>
          <div className="text-sm font-medium">{t('diaryEdit.polishTitle')}</div>
          <p className="mt-1 text-xs text-muted">{t('diaryEdit.polishHint')}</p>
          <AiDisclaimer className="mt-1.5" />

          {polishBusy ? (
            <p className="mt-4 text-sm text-muted">{t('diaryEdit.polishBusy')}</p>
          ) : polishError !== '' ? (
            <ErrorNote>{polishError}</ErrorNote>
          ) : (
            <>
              <textarea
                value={polishResult}
                onChange={(event) => setPolishResult(event.target.value)}
                rows={12}
                className="font-hand mt-3 w-full resize-y rounded-lg border border-line bg-surface-2 p-3 text-sm text-fg outline-none"
              />
              <RevisionChat
                turns={polishTurns}
                busy={polishChatBusy}
                error={polishChatError}
                onSend={(request) => void handlePolishRevise(request)}
              />
            </>
          )}

          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setPolishOpen(false)} className={GHOST_BUTTON}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={applyPolish}
              disabled={polishBusy || polishChatBusy || polishResult.trim() === ''}
              className={`${SOLID_BUTTON} disabled:opacity-40`}
            >
              <Icon name="sparkles" />
              {t('diaryEdit.polishApply')}
            </button>
          </div>
        </Modal>
      )}

      {imageSourceOpen && (
        <ImageSourceDialog
          onPickFile={() => {
            setImageSourceOpen(false)
            imageInputRef.current?.click()
          }}
          onTakePhoto={() => {
            setImageSourceOpen(false)
            cameraInputRef.current?.click()
          }}
          onDraw={() => setSketchOpen(true)}
          onClose={() => setImageSourceOpen(false)}
        />
      )}

      {sketchOpen && (
        <SketchDialog
          onCancel={() => setSketchOpen(false)}
          onDone={(file) => {
            setSketchOpen(false)
            void handleImageFiles([file])
          }}
        />
      )}
      {/* 相册可以多选；拍照一次一张（多按几次就是多张） */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleImagePick}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleImagePick}
      />
    </div>
  )
}
