/**
 * 套餐表单：名字 + 一组「食物库条目 + 克数」。
 *
 * 不存营养值，保存时只写引用；合计在这里实时算，用的是食物库当前的数据。
 * 被删掉的食物会显示成「已删除的食物」，先删掉这一项才能保存。
 */
import ErrorNote from '@/shared/ui/ErrorNote'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import type { HealthFood, HealthMeal, HealthMealItem } from '@/core/db/schema'
import type { HealthFoodBrief } from '@/core/db/store'
import { newId } from '@/core/utils/id'
import { isConfigured, loadAiConfig } from '@/features/ai/aiConfig'
import { compressImage } from '@/features/ai/aiVision'
import AiDisclaimer from '@/features/ai/AiDisclaimer'
import { useI18n } from '@/shared/i18n/context'
import { INPUT, INPUT_NUM } from '@/shared/ui/inputStyles'
import { OUTLINE_BUTTON, SOLID_BUTTON } from '@/shared/ui/buttonStyles'
import { Icon } from '@/shared/ui/icons'
import ImageSourceDialog from '@/shared/ui/ImageSourceDialog'
import PhotoPreview from '@/shared/ui/PhotoPreview'
import { takeNativePhoto, usesNativeCamera } from '@/platform/camera'
import type { FoodDraft } from './FoodForm'
import AiImageAttachments from '@/features/ai/AiImageAttachments'
import { MAX_REFERENCE_IMAGES, addReferenceImage } from './aiImages'
import { analyzeMealPhrase, analyzeMealPhoto } from './mealPhrase'
import type { PhraseItem } from './mealPhrase'
import { foodMacros, formatNum, mealTotals } from './healthMath'
import { compressFoodPhoto } from './foodPhoto'
import FoodPhotoThumbnail from './FoodPhotoThumbnail'
import { foodMatchesQuery } from './foodSort'

interface Part {
  key: string
  foodId: string
  /** 输入框里的原始文本，提交时再校验 */
  grams: string
}

function asParts(items: HealthMealItem[]): Part[] {
  return items.map((item) => ({ key: newId(), foodId: item.foodId, grams: String(item.grams) }))
}

function foodHasPhoto(food: HealthFood | HealthFoodBrief) {
  return 'hasPhoto' in food ? food.hasPhoto : Boolean(food.photo)
}

export default function MealForm({
  initial,
  foods,
  submitLabel,
  onSubmit,
  onCancel,
  onCreateFood,
}: {
  initial?: HealthMeal
  foods: HealthFoodBrief[]
  submitLabel: string
  onSubmit: (draft: { name: string; photo: string | null; items: HealthMealItem[] }) => void
  onCancel: () => void
  /** AI 拆出来、食物库里没有的项：入库并返回新食物，没有这个回调就只能加库里的 */
  onCreateFood?: (draft: FoodDraft) => Promise<HealthFood>
}) {
  const { t } = useI18n()
  const [name, setName] = useState(initial?.name ?? '')
  const [parts, setParts] = useState<Part[]>(() => asParts(initial?.items ?? []))
  const [query, setQuery] = useState('')
  /** 按食物标签筛选；null 表示不限 */
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [error, setError] = useState('')
  /** 这次表单里 AI 新建的食物：不等 live 查询刷新，先并入可选池 */
  const [extraFoods, setExtraFoods] = useState<HealthFood[]>([])

  /** 套餐自己的封面；没有就回退到第一个有照片的成分 */
  const [coverPhoto, setCoverPhoto] = useState<string | null>(initial?.photo ?? null)
  const [coverPicking, setCoverPicking] = useState(false)
  const [coverUploading, setCoverUploading] = useState(false)
  const [coverError, setCoverError] = useState('')
  const coverFileRef = useRef<HTMLInputElement>(null)
  const coverCameraRef = useRef<HTMLInputElement>(null)

  /** AI 对话 */
  const [aiOpen, setAiOpen] = useState(false)
  const [aiMounted, setAiMounted] = useState(false)
  const [chat, setChat] = useState<{ role: 'you' | 'ai'; text: string; images?: string[] }[]>([])
  const [askText, setAskText] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  /** 给 AI 对话的图片参考；拍照识别过的图会自动进来，不落库 */
  const [aiImages, setAiImages] = useState<string[]>([])

  /** 图片导入 */
  const [photoOpen, setPhotoOpen] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [photoNote, setPhotoNote] = useState('')
  const [sourceOpen, setSourceOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)

  const aiReady = isConfigured(loadAiConfig())

  const allFoods: (HealthFood | HealthFoodBrief)[] =
    extraFoods.length === 0 ? foods : [...foods, ...extraFoods]
  const byId = new Map(allFoods.map((food) => [food.id, food]))
  /** 当前可选的食物标签 */
  const foodTags = [...new Set(allFoods.flatMap((food) => food.tags))].sort((a, b) =>
    a.localeCompare(b, 'zh-CN', { numeric: true, sensitivity: 'base' }),
  )
  const keyword = query.trim().toLowerCase()
  const matches = allFoods.filter(
    (food) =>
      foodMatchesQuery(food.name, food.tags, keyword) &&
      (tagFilter === null || food.tags.includes(tagFilter)),
  )
  const missing = parts.filter((part) => !byId.has(part.foodId)).length

  const totals = mealTotals(
    parts.map((part) => ({ foodId: part.foodId, grams: Number(part.grams) || 0 })),
    allFoods,
  )
  /** 自己的封面优先；成分照片只按需取第一张。 */
  const componentCoverId = coverPhoto
    ? null
    : parts.find((part) => {
        const food = byId.get(part.foodId)
        return food ? foodHasPhoto(food) : false
      })?.foodId ?? null

  function addPart(food: HealthFood | HealthFoodBrief) {
    setParts((current) => [
      ...current,
      { key: newId(), foodId: food.id, grams: String(food.servingGrams ?? 100) },
    ])
    setQuery('')
  }

  /**
   * AI 拆出来的项 → 套餐组成：库里有的直接用，没有的按估的每 100g 数值建一条食物。
   * 返回真正加进来的项数。
   */
  async function addParsed(items: PhraseItem[]): Promise<number> {
    let pool = allFoods
    const made: Part[] = []
    for (const item of items) {
      const wanted = (item.matched || item.name).toLowerCase()
      let food = pool.find((each) => each.name.toLowerCase() === wanted)
      if (!food && onCreateFood) {
        food = await onCreateFood({
          name: item.name,
          kcal: item.kcal,
          protein: item.protein,
          carbs: item.carbs,
          fat: item.fat,
          servingName: null,
          servingGrams: null,
          photo: null,
        })
        pool = [...pool, food]
        const created = food
        setExtraFoods((current) => [...current, created])
      }
      if (!food) continue
      made.push({ key: newId(), foodId: food.id, grams: String(item.grams) })
    }
    if (made.length > 0) setParts((current) => [...current, ...made])
    return made.length
  }

  function pushChat(role: 'you' | 'ai', text: string, images?: string[]) {
    setChat((current) => [...current, { role, text, images }])
  }

  /** 一句话描述这一餐，AI 拆完直接补进套餐 */
  async function ask() {
    const text = askText.trim()
    if (text === '' || aiBusy) return
    const sentImages = aiImages.slice(0, MAX_REFERENCE_IMAGES)
    pushChat('you', text, sentImages)
    setAskText('')
    setAiBusy(true)
    try {
      const result = await analyzeMealPhrase(loadAiConfig(), text, allFoods, sentImages)
      if (!result.ok) {
        pushChat('ai', result.error || t('foods.mealAiFailed'))
        return
      }
      const added = await addParsed(result.items)
      pushChat('ai', added > 0 ? t('foods.mealAiAdded', { n: added }) : t('foods.mealAiNothing'))
    } catch (failure) {
      pushChat('ai', (failure as Error).message || t('foods.mealAiFailed'))
    } finally {
      setAiBusy(false)
    }
  }

  /** 拍一张这一餐的照片，拆成几项加进来 */
  async function importPhoto(file: File) {
    setPhotoBusy(true)
    setPhotoError('')
    setPhotoNote('')
    try {
      const dataUrl = await compressImage(file)
      // 识别过的那张图顺手放进附件：结果不满意时，还能带着图继续和 AI 聊
      setAiImages((current) => addReferenceImage(current, dataUrl))
      const result = await analyzeMealPhoto(loadAiConfig(), dataUrl, allFoods)
      if (!result.ok) {
        setPhotoError(result.error || t('foods.photoFailed'))
        return
      }
      const added = await addParsed(result.items)
      if (added === 0) {
        setPhotoError(t('foods.mealAiNothing'))
        return
      }
      setPhotoNote(t('foods.mealPhotoDone', { n: added }))
    } catch (failure) {
      setPhotoError((failure as Error).message || t('foods.photoFailed'))
    } finally {
      setPhotoBusy(false)
    }
  }

  async function takePhoto() {
    if (!usesNativeCamera()) {
      cameraRef.current?.click()
      return
    }
    const shot = await takeNativePhoto()
    if (shot) void importPhoto(shot)
  }

  /** 只压图、不识别：作为套餐自己的封面 */
  async function uploadCover(file: File | undefined) {
    if (!file) return
    setCoverUploading(true)
    setCoverError('')
    try {
      setCoverPhoto(await compressFoodPhoto(file))
    } catch (failure) {
      setCoverError((failure as Error).message || t('foods.photoFailed'))
    } finally {
      setCoverUploading(false)
    }
  }

  async function takeCoverPhoto() {
    if (!usesNativeCamera()) {
      coverCameraRef.current?.click()
      return
    }
    const shot = await takeNativePhoto()
    if (shot) void uploadCover(shot)
  }

  function submit() {
    const trimmed = name.trim()
    if (!trimmed) {
      setError(t('foods.mealNameRequired'))
      return
    }
    if (parts.length === 0) {
      setError(t('foods.mealNeedOne'))
      return
    }
    if (missing > 0) {
      setError(t('foods.mealMissingBlocked', { n: missing }))
      return
    }
    const items: HealthMealItem[] = []
    for (const part of parts) {
      const grams = Number(part.grams)
      if (!Number.isFinite(grams) || grams <= 0) {
        setError(t('intake.gramsInvalid'))
        return
      }
      items.push({ foodId: part.foodId, grams })
    }
    setError('')
    onSubmit({ name: trimmed, photo: coverPhoto, items })
  }

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="text-xs text-muted">{t('foods.mealName')}</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t('foods.mealNamePlaceholder')}
          className={`${INPUT} mt-1`}
        />
      </label>

      {/* 套餐封面：可以自己上传；没有就用第一个有照片的成分 */}
      <div className="flex items-start gap-3 rounded-xl border border-line bg-surface-2 p-2.5">
        {coverPhoto ? (
          <PhotoPreview
            src={coverPhoto}
            alt={t('foods.mealCover')}
            className="h-16 w-16 rounded-lg"
            wrapperClassName="shrink-0"
          />
        ) : componentCoverId ? (
          <FoodPhotoThumbnail
            kind="food"
            id={componentCoverId}
            hasPhoto
            refreshKey={byId.get(componentCoverId)?.updatedAt}
            className="h-16 w-16 rounded-lg"
            wrapperClassName="shrink-0"
          />
        ) : (
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-line px-1 text-center text-[11px] text-muted">
            {t('foods.mealCover')}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="m-0 text-xs text-fg">{t('foods.mealCover')}</p>
          <p className="m-0 mt-0.5 text-[11px] text-muted">{t('foods.mealCoverHint')}</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={coverUploading}
              onClick={() => setCoverPicking(true)}
              className={`${OUTLINE_BUTTON} px-2 py-1 text-xs`}
            >
              <Icon name="image" />
              {coverUploading
                ? t('foods.photoUploading')
                : coverPhoto
                  ? t('foods.photoReplace')
                  : t('foods.photoAdd')}
            </button>
            {coverPhoto && (
              <button
                type="button"
                onClick={() => setCoverPhoto(null)}
                className="rounded-lg px-2 py-1 text-xs text-muted transition-colors hover:text-danger"
              >
                {t('foods.photoRemove')}
              </button>
            )}
          </div>
          {coverError !== '' && <ErrorNote>{coverError}</ErrorNote>}
        </div>
      </div>

      <input
        ref={coverFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          void uploadCover(file)
        }}
      />
      <input
        ref={coverCameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          void uploadCover(file)
        }}
      />
      {coverPicking && (
        <ImageSourceDialog
          onTakePhoto={() => void takeCoverPhoto()}
          onPickFile={() => coverFileRef.current?.click()}
          onClose={() => setCoverPicking(false)}
        />
      )}

      <AiImageAttachments images={aiImages} onChange={setAiImages} />

      {/* 和新增食物同一套入口：AI 聊、图片导入，结果都直接补进「包含的食物」 */}
      {!aiOpen && (
        <button
          type="button"
          onClick={() => {
            setAiMounted(true)
            setAiOpen(true)
          }}
          className={`${OUTLINE_BUTTON} w-full`}
        >
          <Icon name="sparkles" />
          {t('foods.mealAiAsk')}
        </button>
      )}
      {aiMounted && (
        <div className={aiOpen ? 'space-y-2 rounded-xl border border-line bg-surface-2 p-3' : 'hidden'}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="m-0 text-sm text-fg">{t('foods.mealAiAsk')}</p>
              <p className="m-0 mt-0.5 text-xs text-muted">{t('foods.mealAiHint')}</p>
            </div>
            <button
              type="button"
              onClick={() => setAiOpen(false)}
              className="shrink-0 rounded-lg px-2 py-1 text-xs text-muted transition-colors hover:text-fg"
            >
              {t('foods.aiClose')}
            </button>
          </div>

          {!aiReady ? (
            <div className="rounded-xl border border-line bg-surface p-3 text-xs text-muted">
              {t('foods.aiNoConfig')}
              <div className="mt-2">
                <Link to="/me/agent/ai" className="text-brand underline">
                  {t('foods.aiGoSettings')}
                </Link>
              </div>
            </div>
          ) : (
            <>
              {chat.length > 0 && (
                <ul className="m-0 max-h-40 list-none space-y-1 overflow-y-auto p-0">
                  {chat.map((each, index) => (
                    <li
                      key={`${each.role}-${index}`}
                      className={`rounded-lg px-2 py-1.5 text-xs ${
                        each.role === 'you' ? 'bg-brand/10 text-fg' : 'text-muted'
                      }`}
                    >
                      {(each.images?.length ?? 0) > 0 && (
                        <div className="mb-1 flex flex-wrap gap-1">
                          {each.images?.map((image, imageIndex) => (
                            <PhotoPreview
                              key={`${imageIndex}-${image.slice(-16)}`}
                              src={image}
                              alt=""
                              className="h-12 w-12 rounded-md border border-line"
                            />
                          ))}
                        </div>
                      )}
                      {each.text}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-2">
                <input
                  value={askText}
                  onChange={(event) => setAskText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void ask()
                    }
                  }}
                  placeholder={t('foods.mealAiPlaceholder')}
                  className={`${INPUT} flex-1`}
                  disabled={aiBusy}
                />
                <button
                  type="button"
                  onClick={() => void ask()}
                  disabled={aiBusy || askText.trim() === ''}
                  className={`${SOLID_BUTTON} shrink-0`}
                >
                  <Icon name="sparkles" />
                  {aiBusy ? t('foods.aiThinking') : t('foods.aiSend')}
                </button>
              </div>
              <AiDisclaimer kind="health" />
            </>
          )}
        </div>
      )}

      {!photoOpen && (
        <button
          type="button"
          onClick={() => setPhotoOpen(true)}
          className={`${OUTLINE_BUTTON} w-full`}
        >
          <Icon name="camera" />
          {t('foods.mealPhotoAsk')}
        </button>
      )}
      {photoOpen && (
        <div className="space-y-2 rounded-xl border border-line bg-surface-2 p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="m-0 text-sm text-fg">{t('foods.mealPhotoTitle')}</p>
              <p className="m-0 mt-0.5 text-xs text-muted">{t('foods.mealPhotoDesc')}</p>
            </div>
            <button
              type="button"
              onClick={() => setPhotoOpen(false)}
              className="shrink-0 rounded-lg px-2 py-1 text-xs text-muted transition-colors hover:text-fg"
            >
              {t('foods.aiClose')}
            </button>
          </div>

          {!aiReady ? (
            <div className="rounded-xl border border-line bg-surface p-3 text-xs text-muted">
              {t('foods.aiNoConfig')}
              <div className="mt-2">
                <Link to="/me/agent/ai" className="text-brand underline">
                  {t('foods.aiGoSettings')}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => setSourceOpen(true)}
                className={`${SOLID_BUTTON} w-full`}
              >
                <Icon name="camera" />
                {photoBusy ? t('foods.photoReading') : t('foods.mealPhotoPick')}
              </button>
              {photoError !== '' && <ErrorNote>{photoError}</ErrorNote>}
              {photoNote !== '' && <p className="m-0 text-xs text-brand">{photoNote}</p>}
              <AiDisclaimer kind="vision" className="mt-1" />
            </>
          )}
        </div>
      )}

      <div>
        <span className="text-xs text-muted">{t('foods.mealParts')}</span>
        {parts.length === 0 ? (
          <p className="mb-0 mt-1 rounded-xl border border-dashed border-line p-3 text-center text-xs text-muted">
            {t('foods.mealPartEmpty')}
          </p>
        ) : (
          <ul className="m-0 mt-1 list-none space-y-1 p-0">
            {parts.map((part) => {
              const food = byId.get(part.foodId)
              const macros = food ? foodMacros(food, Number(part.grams) || 0) : null
              return (
                <li
                  key={part.key}
                  className="rounded-lg border border-line px-2 py-1.5"
                >
                  <div className="flex items-center gap-2">
                    {food && foodHasPhoto(food) && (
                      <FoodPhotoThumbnail
                        kind="food"
                        id={food.id}
                        hasPhoto
                        refreshKey={food.updatedAt}
                        className="h-8 w-8 rounded-md"
                        wrapperClassName="shrink-0"
                      />
                    )}
                    <span
                      className={`min-w-0 flex-1 truncate text-sm ${
                        food ? 'text-fg' : 'text-danger'
                      }`}
                    >
                      {food ? food.name : t('foods.mealUnknownPart')}
                    </span>
                    <input
                      value={part.grams}
                      onChange={(event) =>
                        setParts((current) =>
                          current.map((each) =>
                            each.key === part.key ? { ...each, grams: event.target.value } : each,
                          ),
                        )
                      }
                      inputMode="decimal"
                      aria-label={t('intake.mealGrams')}
                      className={INPUT_NUM}
                    />
                    <span className="shrink-0 text-xs text-muted">g</span>
                    <button
                      type="button"
                      onClick={() =>
                        setParts((current) => current.filter((each) => each.key !== part.key))
                      }
                      aria-label={t('intake.mealRemovePart')}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base text-muted transition-colors hover:text-danger"
                    >
                      ✕
                    </button>
                  </div>
                  {macros && (
                    <span className="mt-0.5 block text-xs text-muted">
                      {t('intake.preview', {
                        kcal: macros.kcal,
                        protein: macros.protein,
                      })}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div>
        <span className="text-xs text-muted">{t('foods.mealAddPart')}</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('foods.mealSearch')}
          className={`${INPUT} mt-1`}
        />
        {foodTags.length > 0 && (
          <div
            role="group"
            aria-label={t('foods.filterTags')}
            className="mt-1 flex gap-1.5 overflow-x-auto pb-1"
          >
            {[
              { value: null, label: t('foods.filterAll') },
              ...foodTags.map((tag) => ({ value: tag, label: tag })),
            ].map((item) => {
              const active = tagFilter === item.value
              return (
                <button
                  key={item.value === null ? 'filter:all' : `tag:${item.value}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTagFilter(item.value)}
                  className={`shrink-0 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                    active
                      ? 'border-brand bg-brand/10 text-brand'
                      : 'border-line bg-surface text-muted hover:text-fg'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        )}
        {matches.length === 0 ? (
          <p className="mb-0 mt-1 text-xs text-muted">{t('foods.mealNoMatch')}</p>
        ) : (
          <ul className="m-0 mt-1 max-h-40 list-none space-y-1 overflow-y-auto p-0">
            {matches.map((food) => (
              <li key={food.id}>
                <button
                  type="button"
                  onClick={() => addPart(food)}
                  className="flex w-full items-center gap-2 rounded-lg border border-line p-2 text-left transition-colors hover:border-brand/50"
                >
                  {foodHasPhoto(food) && (
                    <FoodPhotoThumbnail
                      kind="food"
                      id={food.id}
                      hasPhoto
                      refreshKey={food.updatedAt}
                      className="h-9 w-9 rounded-md"
                      wrapperClassName="shrink-0"
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-fg">{food.name}</span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {t('intake.per100', { kcal: formatNum(food.kcal) })}
                      {food.servingName && food.servingGrams
                        ? ` · ${food.servingName} · ${formatNum(food.servingGrams)} g`
                        : ''}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="m-0 text-xs text-fg">
        {t('foods.mealTotal', {
          kcal: totals.kcal,
          protein: totals.protein,
          grams: totals.grams,
        })}
        {missing > 0 && (
          <span className="ml-2 text-danger">{t('foods.mealMissing', { n: missing })}</span>
        )}
      </p>

      {error !== '' && <ErrorNote>{error}</ErrorNote>}

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} className={OUTLINE_BUTTON}>
          {t('common.cancel')}
        </button>
        <button type="button" onClick={submit} className={SOLID_BUTTON}>
          <Icon name="check" />
          {submitLabel}
        </button>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void importPhoto(file)
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void importPhoto(file)
        }}
      />

      {sourceOpen && (
        <ImageSourceDialog
          onPickFile={() => fileRef.current?.click()}
          onTakePhoto={() => void takePhoto()}
          onClose={() => setSourceOpen(false)}
        />
      )}
    </div>
  )
}
