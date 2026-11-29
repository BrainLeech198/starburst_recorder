/**
 * 编辑单条摄入：名称、时间、份量与四项营养值。
 *
 * 普通记录改份量时按原快照比例重算未手动调整的营养值；套餐可按份数等比缩放，
 * 也能逐项改成分克数，营养和合计都按每项原快照比例重算。
 */
import { useState } from 'react'
import type { HealthFood, HealthIntake, HealthMeal, IntakeComponent } from '@/core/db/schema'
import { formatDate } from '@/core/utils/dateKey'
import { useToast } from '@/app/providers/ToastProvider'
import { useI18n } from '@/shared/i18n/context'
import Modal from '@/shared/ui/Modal'
import { GHOST_BUTTON, SOLID_BUTTON } from '@/shared/ui/buttonStyles'
import { Icon } from '@/shared/ui/icons'
import { INPUT } from '@/shared/ui/inputStyles'
import { formatNum, mealServingGrams, round2, sumMacros } from './healthMath'
import { saveHealthFood, saveIntake } from './healthRepo'

interface ComponentDraft {
  /** 原始成分：克数比例与营养都以它为基准 */
  base: IntakeComponent
  text: string
}

type IntakeMacroField = 'kcal' | 'protein' | 'carbs' | 'fat'

function isClock(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

function positiveNumber(text: string) {
  const value = Number(text)
  return text.trim() !== '' && Number.isFinite(value) && value > 0 ? value : null
}

function macroNumber(text: string) {
  const value = Number(text)
  return text.trim() !== '' && Number.isFinite(value) && value >= 0 ? round2(value) : null
}

export default function IntakeEditDialog({
  intake,
  linkedFood = null,
  servingFood = null,
  servingMeal = null,
  syncLibrary = false,
  onClose,
}: {
  intake: HealthIntake
  /** 这条摄入来自食物库时对应的食物；同步编辑要把数值写回去 */
  linkedFood?: HealthFood | null
  /** 食物库里当前定义的标准份量；用于按份数编辑历史摄入 */
  servingFood?: Pick<HealthFood, 'servingName' | 'servingGrams'> | null
  /** 当前套餐的一份配方克数；用于按份数缩放历史成分快照 */
  servingMeal?: Pick<HealthMeal, 'items'> | null
  /** 用户选了「同时更新食物库」 */
  syncLibrary?: boolean
  onClose: () => void
}) {
  const { t } = useI18n()
  const { showToast } = useToast()
  const hasComponents = (intake.components?.length ?? 0) > 0
  const servingGrams =
    servingFood?.servingGrams && servingFood.servingGrams > 0
      ? servingFood.servingGrams
      : null
  const servingMealGrams = servingMeal ? mealServingGrams(servingMeal.items) : null
  const canEditMealServings = hasComponents && servingMealGrams !== null
  const [name, setName] = useState(intake.name)
  const [time, setTime] = useState(intake.time)
  const [gramsText, setGramsText] = useState(String(intake.grams))
  const [servingsText, setServingsText] = useState(
    servingGrams && intake.grams > 0
      ? String(round2(intake.grams / servingGrams))
      : '',
  )
  const [mealServingsText, setMealServingsText] = useState(() => {
    const recordedGrams = (intake.components ?? []).reduce((total, part) => total + part.grams, 0)
    return servingMealGrams !== null && recordedGrams > 0
      ? String(round2(recordedGrams / servingMealGrams))
      : ''
  })
  const [kcalText, setKcalText] = useState(String(intake.kcal))
  const [proteinText, setProteinText] = useState(String(intake.protein))
  const [carbsText, setCarbsText] = useState(String(intake.carbs))
  const [fatText, setFatText] = useState(String(intake.fat))
  const [manualMacros, setManualMacros] = useState<Record<IntakeMacroField, boolean>>({
    kcal: false,
    protein: false,
    carbs: false,
    fat: false,
  })
  const [componentDrafts, setComponentDrafts] = useState<ComponentDraft[]>(
    (intake.components ?? []).map((component) => ({
      base: component,
      text: String(component.grams),
    })),
  )

  const components = componentDrafts.map(({ base, text }) => {
    const grams = positiveNumber(text)
    const ratio = grams === null || base.grams <= 0 ? 0 : grams / base.grams
    return {
      foodId: base.foodId,
      name: base.name,
      grams: grams ?? 0,
      kcal: round2(base.kcal * ratio),
      protein: round2(base.protein * ratio),
      carbs: round2(base.carbs * ratio),
      fat: round2(base.fat * ratio),
      valid: grams !== null,
    }
  })
  const componentTotals = sumMacros(components)

  function handleMacroChange(field: IntakeMacroField, value: string) {
    setManualMacros((current) => ({ ...current, [field]: true }))
    if (field === 'kcal') setKcalText(value)
    else if (field === 'protein') setProteinText(value)
    else if (field === 'carbs') setCarbsText(value)
    else setFatText(value)
  }

  function updateMacrosForGrams(nextGrams: number | null) {
    if (nextGrams === null || intake.grams <= 0) return

    const ratio = nextGrams / intake.grams
    if (!manualMacros.kcal) setKcalText(String(round2(intake.kcal * ratio)))
    if (!manualMacros.protein) setProteinText(String(round2(intake.protein * ratio)))
    if (!manualMacros.carbs) setCarbsText(String(round2(intake.carbs * ratio)))
    if (!manualMacros.fat) setFatText(String(round2(intake.fat * ratio)))
  }

  function handleGramsChange(value: string) {
    setGramsText(value)
    const nextGrams = positiveNumber(value)
    if (servingGrams !== null) {
      const parsed = Number(value)
      setServingsText(
        value.trim() !== '' && Number.isFinite(parsed) && parsed >= 0
          ? String(round2(parsed / servingGrams))
          : '',
      )
    }
    updateMacrosForGrams(nextGrams)
  }

  function handleServingsChange(value: string) {
    setServingsText(value)
    if (servingGrams === null) return
    const servings = positiveNumber(value)
    if (servings === null) {
      setGramsText('')
      return
    }
    const nextGrams = round2(servings * servingGrams)
    setGramsText(String(nextGrams))
    updateMacrosForGrams(nextGrams)
  }

  function handleMealServingsChange(value: string) {
    setMealServingsText(value)
    if (servingMealGrams === null) return
    const servings = positiveNumber(value)
    if (servings === null || components.some((component) => !component.valid)) return

    const currentGrams = components.reduce((total, component) => total + component.grams, 0)
    if (currentGrams <= 0) return
    const targetGrams = servings * servingMealGrams
    const ratio = targetGrams / currentGrams
    setComponentDrafts((current) =>
      current.map((draft) => {
        const grams = positiveNumber(draft.text)
        return grams === null ? draft : { ...draft, text: String(round2(grams * ratio)) }
      }),
    )
  }

  function handleComponentGramsChange(index: number, value: string) {
    const nextDrafts = componentDrafts.map((draft, position) =>
      position === index ? { ...draft, text: value } : draft,
    )
    setComponentDrafts(nextDrafts)
    if (!canEditMealServings) return
    if (nextDrafts.some((draft) => positiveNumber(draft.text) === null)) {
      setMealServingsText('')
      return
    }
    const total = nextDrafts.reduce((sum, draft) => sum + positiveNumber(draft.text)!, 0)
    setMealServingsText(String(round2(total / servingMealGrams)))
  }

  const grams = positiveNumber(gramsText)
  const kcal = macroNumber(kcalText)
  const protein = macroNumber(proteinText)
  const carbs = macroNumber(carbsText)
  const fat = macroNumber(fatText)
  const valid =
    name.trim() !== '' &&
    isClock(time) &&
    (!canEditMealServings || positiveNumber(mealServingsText) !== null) &&
    (hasComponents
      ? components.every((component) => component.valid)
      : grams !== null && kcal !== null && protein !== null && carbs !== null && fat !== null)

  async function handleSave() {
    if (!valid) return
    if (hasComponents) {
      const parts: IntakeComponent[] = components.map((component) => ({
        foodId: component.foodId,
        name: component.name,
        grams: round2(component.grams),
        kcal: component.kcal,
        protein: component.protein,
        carbs: component.carbs,
        fat: component.fat,
      }))
      const totals = sumMacros(parts)
      await saveIntake({
        ...intake,
        name: name.trim(),
        time,
        grams: round2(parts.reduce((sum, part) => sum + part.grams, 0)),
        ...totals,
        components: parts,
      })
    } else {
      await saveIntake({
        ...intake,
        name: name.trim(),
        time,
        grams: round2(grams!),
        kcal: kcal!,
        protein: protein!,
        carbs: carbs!,
        fat: fat!,
      })
      // 同步模式把这次的总量折算回每 100g，写回食物库
      if (syncLibrary && linkedFood && grams! > 0) {
        const ratio = 100 / grams!
        await saveHealthFood({
          ...linkedFood,
          name: name.trim(),
          kcal: round2(kcal! * ratio),
          protein: round2(protein! * ratio),
          carbs: round2(carbs! * ratio),
          fat: round2(fat! * ratio),
        })
      }
    }
    showToast({
      message: t(syncLibrary && linkedFood ? 'health.intakeUpdatedLibrary' : 'health.intakeUpdated'),
    })
    onClose()
  }

  return (
    <Modal size="sm" label={t('health.intakeEditTitle')} onClose={onClose}>
      <h2 className="text-base font-medium">{t('health.intakeEditTitle')}</h2>
      <p className="mt-1 text-xs text-muted">
        {formatDate(intake.dateKey, t)} · {intake.code}
      </p>

      <label className="mt-4 block">
        <span className="text-xs text-muted">{t('foods.name')}</span>
        <input
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={INPUT + ' mt-1 w-full'}
        />
      </label>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-xs text-muted">{t('intake.time')}</span>
          <input
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            className={INPUT + ' mt-1 w-full tabular-nums'}
          />
        </label>
        {!hasComponents && servingGrams !== null && (
          <label className="block">
            <span className="text-xs text-muted">{t('intake.servings')}</span>
            <input
              value={servingsText}
              onChange={(event) => handleServingsChange(event.target.value)}
              inputMode="decimal"
              aria-label={t('intake.servings')}
              className={INPUT + ' mt-1 w-full tabular-nums'}
            />
            <span className="mt-1 block text-[11px] text-muted">
              {t('intake.servingOf', {
                name: servingFood?.servingName || t('foods.standardServing'),
                grams: formatNum(servingGrams),
              })}
            </span>
          </label>
        )}
        {canEditMealServings && servingMealGrams !== null && (
          <label className="block">
            <span className="text-xs text-muted">{t('intake.servings')}</span>
            <input
              value={mealServingsText}
              onChange={(event) => handleMealServingsChange(event.target.value)}
              inputMode="decimal"
              aria-label={t('intake.servings')}
              disabled={components.some((component) => !component.valid)}
              className={INPUT + ' mt-1 w-full tabular-nums disabled:opacity-50'}
            />
            <span className="mt-1 block text-[11px] text-muted">
              {t('intake.servingOf', {
                name: t('foods.standardServing'),
                grams: formatNum(servingMealGrams),
              })}
            </span>
          </label>
        )}
        {!hasComponents && (
          <label className={servingGrams !== null ? 'col-span-2 block' : 'block'}>
            <span className="text-xs text-muted">{t('intake.grams')}</span>
            <input
              value={gramsText}
              onChange={(event) => handleGramsChange(event.target.value)}
              inputMode="decimal"
              className={INPUT + ' mt-1 w-full tabular-nums'}
            />
          </label>
        )}
      </div>

      {hasComponents ? (
        <div className="mt-4">
          <p className="m-0 text-xs font-medium text-muted">{t('health.intakeEditComponents')}</p>
          <ul className="m-0 mt-2 list-none space-y-2 p-0">
            {componentDrafts.map((draft, index) => (
              <li
                key={`${draft.base.foodId ?? 'manual'}-${index}`}
                className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-lg bg-surface-2 px-2 py-1.5"
              >
                <span className="min-w-0 truncate text-xs text-fg">{draft.base.name}</span>
                <input
                  value={draft.text}
                  aria-label={`${draft.base.name} ${t('intake.grams')}`}
                  inputMode="decimal"
                  onChange={(event) => handleComponentGramsChange(index, event.target.value)}
                  className={INPUT + ' w-20 shrink-0 py-1 text-center tabular-nums'}
                />
              </li>
            ))}
          </ul>
          <p className="m-0 mt-2 text-xs tabular-nums text-muted">
            {t('health.intakeEditTotal', {
              grams: round2(components.reduce((sum, item) => sum + item.grams, 0)),
              kcal: componentTotals.kcal,
              protein: componentTotals.protein,
            })}
          </p>
          <p className="m-0 mt-1 text-[11px] text-muted">{t('health.intakeEditComponentHint')}</p>
        </div>
      ) : (
        <>
          <p className="m-0 mt-4 text-xs font-medium text-muted">{t('health.detailMacros')}</p>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-muted">{t('foods.kcal')}</span>
              <input
                value={kcalText}
                onChange={(event) => handleMacroChange('kcal', event.target.value)}
                inputMode="decimal"
                className={INPUT + ' mt-1 w-full tabular-nums'}
              />
            </label>
            <label className="block">
              <span className="text-xs text-muted">{t('foods.protein')}</span>
              <input
                value={proteinText}
                onChange={(event) => handleMacroChange('protein', event.target.value)}
                inputMode="decimal"
                className={INPUT + ' mt-1 w-full tabular-nums'}
              />
            </label>
            <label className="block">
              <span className="text-xs text-muted">{t('foods.carbs')}</span>
              <input
                value={carbsText}
                onChange={(event) => handleMacroChange('carbs', event.target.value)}
                inputMode="decimal"
                className={INPUT + ' mt-1 w-full tabular-nums'}
              />
            </label>
            <label className="block">
              <span className="text-xs text-muted">{t('foods.fat')}</span>
              <input
                value={fatText}
                onChange={(event) => handleMacroChange('fat', event.target.value)}
                inputMode="decimal"
                className={INPUT + ' mt-1 w-full tabular-nums'}
              />
            </label>
          </div>
          <p className="m-0 mt-2 text-[11px] text-muted">{t('health.intakeEditHint')}</p>
        </>
      )}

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
          {t('health.intakeEditSave')}
        </button>
      </div>
    </Modal>
  )
}
