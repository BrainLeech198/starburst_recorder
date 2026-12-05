import { describe, expect, it } from 'vitest'
import {
  activityFromQuestions,
  barPercent,
  barScale,
  bmr,
  combineIntakeDrafts,
  dayTargets,
  derivedTdee,
  derivedTdeeEstimate,
  effectiveTargetKcal,
  estimateTdee,
  filterWeightOutliers,
  foodMacros,
  isWeighDay,
  mealServingGrams,
  mealTotals,
  mealTotalsFromMap,
  macroKcal,
  macroEnergySharePercent,
  macroGramSharePercent,
  missingProfileFields,
  minimumPlausibleTdee,
  recentDominantDerivedTdeeEstimate,
  remainingKcal,
  rollingWeightAverages,
  suggestProteinForPlan,
  sumMacros,
  weekdayOf,
  weightSlopePerDay,
} from './healthMath'
import type { HealthProfile } from '@/core/db/schema'

function profile(overrides: Partial<HealthProfile> = {}): HealthProfile {
  return {
    id: 'me',
    sex: 'male',
    age: 20,
    heightCm: 176,
    weightKg: 63,
    weightAt: 1,
    activity: 'sedentary',
    tdee: 2350,
    targetKcal: 2050,
    proteinTarget: 100,
    plan: '',
    note: '',
    weighDay: null,
    weighTime: '07:00',
    idealBedtime: '23:00',
    idealWakeTime: '07:00',
    weighIns: [],
    updatedAt: 1,
    ...overrides,
  }
}

describe('健康计算的公式部分', () => {
  it('Mifflin-St Jeor 男女常数不同', () => {
    const base = { age: 20, heightCm: 176, weightKg: 63 }
    expect(bmr({ ...base, sex: 'male' })).toBe(1635)
    expect(bmr({ ...base, sex: 'female' })).toBe(1469)
  })

  it('缺字段时不瞎算', () => {
    expect(bmr({ sex: null, age: 20, heightCm: 176, weightKg: 63 })).toBeNull()
    expect(estimateTdee({ sex: 'male', age: null, heightCm: 176, weightKg: 63, activity: 'light' })).toBeNull()
  })

  it('活动系数乘完保留两位小数', () => {
    expect(
      estimateTdee({ sex: 'male', age: 20, heightCm: 176, weightKg: 63, activity: 'sedentary' }),
    ).toBe(1962)
    expect(
      estimateTdee({ sex: 'male', age: 20, heightCm: 176, weightKg: 63, activity: 'moderate' }),
    ).toBe(2534.25)
  })
})

describe('食物换算与当日汇总', () => {
  const chicken = {
    id: 'f1',
    name: '鸡胸肉',
    kcal: 165,
    protein: 31,
    carbs: 0,
    fat: 3.6,
    servingName: '1 块',
    servingGrams: 120,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
  }

  it('按克数等比换算', () => {
    expect(foodMacros(chicken, 120)).toEqual({ kcal: 198, protein: 37.2, carbs: 0, fat: 4.32 })
  })

  it('复用食物索引时与食物列表计算结果一致', () => {
    const mealItems = [{ foodId: chicken.id, grams: 120 }]
    const foodIndex = new Map([[chicken.id, chicken]])
    expect(mealTotalsFromMap(mealItems, foodIndex)).toEqual(mealTotals(mealItems, [chicken]))
  })

  it('套餐标准份量取当前配方各项克数之和，配方无效时不提供份数', () => {
    expect(mealServingGrams([{ grams: 180 }, { grams: 270 }])).toBe(450)
    expect(mealServingGrams([])).toBeNull()
    expect(mealServingGrams([{ grams: 180 }, { grams: 0 }])).toBeNull()
    expect(mealServingGrams([{ grams: Number.NaN }])).toBeNull()
  })

  it('三大营养素反推热量', () => {
    expect(macroKcal(30, 40, 10)).toBe(370)
  })

  it('汇总一天的多笔', () => {
    const total = sumMacros([
      foodMacros(chicken, 120),
      { kcal: 300, protein: 5, carbs: 60, fat: 2 },
    ])
    expect(total).toEqual({ kcal: 498, protein: 42.2, carbs: 60, fat: 6.32 })
  })

  it('剩余额度可以是负数', () => {
    expect(remainingKcal(2050, 1600)).toBe(450)
    expect(remainingKcal(2050, 2400)).toBe(-350)
    expect(remainingKcal(null, 2400)).toBeNull()
  })
})

describe('餐次合并快照', () => {
  it('多项食物合成一个餐次时保留逐项快照并重算总量', () => {
    const result = combineIntakeDrafts([
      {
        foodId: 'f1',
        name: '吐司',
        grams: 60,
        kcal: 150,
        protein: 5,
        carbs: 27,
        fat: 2,
        components: [],
      },
      {
        foodId: 'f2',
        name: '牛奶',
        grams: 200,
        kcal: 122,
        protein: 6.4,
        carbs: 9.6,
        fat: 6.4,
        components: [],
      },
    ])

    expect(result).toEqual({
      components: [
        { foodId: 'f1', name: '吐司', grams: 60, kcal: 150, protein: 5, carbs: 27, fat: 2 },
        { foodId: 'f2', name: '牛奶', grams: 200, kcal: 122, protein: 6.4, carbs: 9.6, fat: 6.4 },
      ],
      grams: 260,
      kcal: 272,
      protein: 11.4,
      carbs: 36.6,
      fat: 8.4,
    })
  })
})

describe('进度条的比例', () => {
  it('量程固定到 TDEE 的 1.35 倍', () => {
    expect(barScale(2350)).toBe(3172.5)
    expect(barScale(null)).toBe(0)
  })

  it('超出量程时停在 100%', () => {
    expect(barPercent(1586.5, 3173)).toBeCloseTo(50, 5)
    expect(barPercent(5000, 3173)).toBe(100)
  })

  it('宏量营养素颜色段按供能占比分配，不受记录热量口径影响', () => {
    expect(macroEnergySharePercent(160, 400)).toBe(40)
    expect(macroEnergySharePercent(0, 0)).toBe(0)
  })

  it('摄入条三种颜色按各自克数占比显示', () => {
    const totalGrams = 88.05 + 184.48 + 122.25
    const protein = macroGramSharePercent(88.05, totalGrams)
    const carbs = macroGramSharePercent(184.48, totalGrams)
    const fat = macroGramSharePercent(122.25, totalGrams)

    expect(protein).toBeCloseTo(22.3, 1)
    expect(carbs).toBeCloseTo(46.7, 1)
    expect(fat).toBeCloseTo(31, 0)
    expect(carbs).toBeGreaterThan(fat)
    expect(fat).toBeGreaterThan(protein)
    expect(macroGramSharePercent(-5, 0)).toBe(0)
  })
})

describe('档案完整性', () => {
  it('全填了就没有缺项', () => {
    expect(missingProfileFields(profile())).toEqual([])
  })

  it('没填过时把该填的都列出来', () => {
    expect(missingProfileFields(undefined)).toHaveLength(5)
  })

  it('目标热量是可选项', () => {
    expect(missingProfileFields(profile({ targetKcal: null }))).toEqual([])
  })

  it('目标热量留空时跟随档案 TDEE，明确填写时保留自定义值', () => {
    expect(effectiveTargetKcal(profile({ targetKcal: null, tdee: 2450 }))).toBe(2450)
    expect(effectiveTargetKcal(profile({ targetKcal: 2350, tdee: 2450 }))).toBe(2350)
    expect(effectiveTargetKcal(profile({ targetKcal: null, tdee: null }))).toBeNull()
  })
})

describe('蛋白目标与计划联动', () => {
  it('减脂比维持给更高的蛋白系数', () => {
    expect(suggestProteinForPlan(63, 'cut')).toBe(113.4) // 63 × 1.8
    expect(suggestProteinForPlan(63, 'maintain')).toBe(100.8) // 63 × 1.6
  })

  it('增肌系数最高', () => {
    expect(suggestProteinForPlan(63, 'bulk')).toBe(126) // 63 × 2.0
  })

  it('没体重或没计划时不给建议', () => {
    expect(suggestProteinForPlan(null, 'cut')).toBeNull()
    expect(suggestProteinForPlan(63, undefined)).toBe(100.8)
  })
})

describe('活动水平小助手', () => {
  it('完全不运动就是久坐', () => {
    expect(activityFromQuestions(0, 0)).toBe('sedentary')
  })

  it('每周 4 次每次 45 分钟算中度', () => {
    expect(activityFromQuestions(4, 45)).toBe('moderate')
  })

  it('每周 6 次以上算高强度', () => {
    expect(activityFromQuestions(6, 30)).toBe('high')
  })
})

describe('每天的目标线', () => {
  function intake(overrides: {
    time: string
    createdAt?: number
    tdeeSnapshot?: number | null
    targetKcalSnapshot?: number | null
    proteinTargetSnapshot?: number | null
  }) {
    return {
      time: overrides.time,
      createdAt: overrides.createdAt ?? 1,
      tdeeSnapshot: overrides.tdeeSnapshot ?? null,
      targetKcalSnapshot: overrides.targetKcalSnapshot ?? null,
      proteinTargetSnapshot: overrides.proteinTargetSnapshot ?? null,
    }
  }

  it('当天没记过就用当前档案', () => {
    expect(dayTargets([], profile())).toEqual({
      tdee: 2350,
      targetKcal: 2050,
      proteinTarget: 100,
    })
  })

  it('按当天第一笔的快照走，后面补记不改线', () => {
    const list = [
      intake({ time: '12:30', tdeeSnapshot: 2400, targetKcalSnapshot: 2100, proteinTargetSnapshot: 110 }),
      intake({ time: '08:10', tdeeSnapshot: 2200, targetKcalSnapshot: 1900, proteinTargetSnapshot: 90 }),
    ]
    // 08:10 才是第一笔，即使数组里排在后面
    expect(dayTargets(list, profile())).toEqual({
      tdee: 2200,
      targetKcal: 1900,
      proteinTarget: 90,
    })
  })

  it('第一笔是旧记录没有快照就整段回退到当前档案', () => {
    const list = [
      intake({ time: '08:00' }),
      intake({ time: '12:00', tdeeSnapshot: 2000, targetKcalSnapshot: 1800, proteinTargetSnapshot: 80 }),
    ]
    expect(dayTargets(list, profile())).toEqual({
      tdee: 2350,
      targetKcal: 2050,
      proteinTarget: 100,
    })
  })

  it('今天改了档案，今天的线跟着新档案走，而不是第一笔的旧快照', () => {
    const list = [
      intake({ time: '08:00', tdeeSnapshot: 2200, targetKcalSnapshot: 1900, proteinTargetSnapshot: 90 }),
    ]
    const changed = profile({ tdee: 2400, targetKcal: 2100, proteinTarget: 120 })
    expect(dayTargets(list, changed, true)).toEqual({
      tdee: 2400,
      targetKcal: 2100,
      proteinTarget: 120,
    })
  })

  it('过去的日子仍按当天第一笔的快照，改档案不倒改历史', () => {
    const list = [
      intake({ time: '08:00', tdeeSnapshot: 2200, targetKcalSnapshot: 1900, proteinTargetSnapshot: 90 }),
    ]
    const changed = profile({ tdee: 2400, targetKcal: 2100, proteinTarget: 120 })
    expect(dayTargets(list, changed, false)).toEqual({
      tdee: 2200,
      targetKcal: 1900,
      proteinTarget: 90,
    })
  })

  it('今天目标留空时跟随 TDEE；蛋白目标仍回退到第一笔快照', () => {
    const list = [
      intake({ time: '08:00', tdeeSnapshot: 2200, targetKcalSnapshot: 1900, proteinTargetSnapshot: 90 }),
    ]
    const changed = profile({ tdee: 2400, targetKcal: null, proteinTarget: null })
    expect(dayTargets(list, changed, true)).toEqual({
      tdee: 2400,
      targetKcal: 2400,
      proteinTarget: 90,
    })
  })
})

describe('推算 TDEE（能量收支法）', () => {
  const days = (start: string, count: number) => {
    const out: string[] = []
    const base = new Date(start + 'T00:00:00Z').getTime()
    for (let i = 0; i < count; i += 1) {
      out.push(new Date(base + i * 86400000).toISOString().slice(0, 10))
    }
    return out
  }
  const intakeFull = (start: string, count: number, kcal: number) =>
    Object.fromEntries(days(start, count).map((d) => [d, kcal]))
  const interval = { startDateKey: '2026-10-01', endDateKeyExclusive: '2026-10-16' }
  const stableWeights = [
    { dateKey: '2026-10-01', weightKg: 62 },
    { dateKey: '2026-10-05', weightKg: 62 },
    { dateKey: '2026-10-10', weightKg: 62 },
    { dateKey: '2026-10-15', weightKg: 62 },
  ]

  it('体重稳定时约等于日均摄入', () => {
    const result = derivedTdee({
      ...interval,
      weighIns: stableWeights,
      intakeKcalByDay: intakeFull('2026-10-01', 15, 2000),
    })
    expect(result).toBe(2000)
  })

  it('近期值占九成、前 90 天历史值只占一成', () => {
    const endDateKeyExclusive = '2026-12-01'
    const recentWeights = days('2026-11-01', 30)
      .filter((_, index) => index % 7 === 0)
      .map((dateKey) => ({ dateKey, weightKg: 62 }))
    const historyWeights = days('2026-08-03', 90)
      .filter((_, index) => index % 7 === 0)
      .map((dateKey) => ({ dateKey, weightKg: 62 }))
    const result = recentDominantDerivedTdeeEstimate({
      endDateKeyExclusive,
      weighIns: [...historyWeights, ...recentWeights],
      intakeKcalByDay: {
        ...intakeFull('2026-08-03', 90, 1700),
        ...intakeFull('2026-11-01', 30, 2200),
      },
    })
    expect(result).toEqual({ value: 2150, intakeDays: 30, weighInCount: 5 })
  })

  it('近期样本不足时不让历史窗口单独产生 TDEE', () => {
    const endDateKeyExclusive = '2026-12-01'
    const historyWeights = days('2026-08-03', 90)
      .filter((_, index) => index % 7 === 0)
      .map((dateKey) => ({ dateKey, weightKg: 62 }))
    const recentWeights = days('2026-11-01', 30)
      .filter((_, index) => index % 7 === 0)
      .map((dateKey) => ({ dateKey, weightKg: 62 }))
    const recentIntakes = intakeFull('2026-11-01', 6, 2200)
    const result = recentDominantDerivedTdeeEstimate({
      endDateKeyExclusive,
      weighIns: [...historyWeights, ...recentWeights],
      intakeKcalByDay: {
        ...intakeFull('2026-08-03', 90, 1700),
        ...recentIntakes,
      },
    })
    expect(result).toEqual({ value: null, intakeDays: 6, weighInCount: 5 })
  })

  it('对日常平稳体重中的孤立突变做七日平滑，并保留原始记录', () => {
    const raw = days('2026-10-01', 7).map((dateKey) => ({ dateKey, weightKg: 62 }))
    raw[3].weightKg = 64.5
    const clean = filterWeightOutliers(raw)
    expect(clean.map((point) => point.dateKey)).not.toContain('2026-10-04')
    expect(raw[3].weightKg).toBe(64.5)
    expect(rollingWeightAverages(clean).every((point) => point.weightKg === 62)).toBe(true)
    expect(weightSlopePerDay(rollingWeightAverages(clean))).toBe(0)
  })

  it('没有后续记录确认时保留最新的体重点', () => {
    const recent = [
      { dateKey: '2026-10-01', weightKg: 62 },
      { dateKey: '2026-10-02', weightKg: 62 },
      { dateKey: '2026-10-03', weightKg: 64.5 },
    ]

    expect(filterWeightOutliers(recent).map((point) => point.dateKey)).toContain('2026-10-03')
  })

  it('滚动均值包含图中最新记录，而不只使用区间外背景', () => {
    const context = [
      { dateKey: '2026-10-01', weightKg: 62 },
      { dateKey: '2026-10-02', weightKg: 62 },
    ]
    const latest = { dateKey: '2026-10-03', weightKg: 64.5 }

    expect(rollingWeightAverages([latest], [...context, latest])[0].weightKg).toBeCloseTo(62.83, 2)
  })

  it('BMR 下限只拦截不可信估值，不会把估值硬抬高', () => {
    const floor = minimumPlausibleTdee(
      { sex: 'male', age: 20, heightCm: 176, weightKg: 61.65 },
      [],
      '2026-10-16',
    )
    expect(floor).toBe(1783.65)
    expect(
      derivedTdeeEstimate({
        ...interval,
        weighIns: stableWeights,
        intakeKcalByDay: intakeFull('2026-10-01', 15, 1700),
        minimumTdee: floor,
      })?.value,
    ).toBeNull()
    expect(
      derivedTdee({
        ...interval,
        weighIns: stableWeights,
        intakeKcalByDay: intakeFull('2026-10-01', 15, 1700),
      }),
    ).toBe(1700)
  })

  it('30 天摄入与平稳体重不会被临近日的孤立高值拉成极低 TDEE，且排除今天', () => {
    const omitted = new Set(['2026-10-28', '2026-11-03', '2026-11-10'])
    const weighIns = days('2026-10-25', 28)
      .filter((dateKey) => !omitted.has(dateKey))
      .map((dateKey) => ({
        dateKey,
        weightKg:
          dateKey === '2026-10-25'
            ? 61.8
            : dateKey === '2026-11-19'
              ? 63.75
              : dateKey === '2026-11-21'
                ? 61.65
                : 61.7,
      }))
    const result = derivedTdeeEstimate({
      startDateKey: '2026-10-23',
      endDateKeyExclusive: '2026-11-21',
      weighIns,
      intakeKcalByDay: intakeFull('2026-10-23', 30, 2408),
      minimumTdee: 1783.65,
    })
    expect(result?.intakeDays).toBe(29)
    expect(result?.weighInCount).toBe(23)
    expect(result?.value).not.toBeNull()
    expect(Math.abs((result?.value ?? 0) - 2408)).toBeLessThan(100)
  })

  it('掉秤就把消耗算高', () => {
    // 14 天约掉 1kg，回归斜率为负，推算消耗高于摄入。
    const result = derivedTdee({
      ...interval,
      weighIns: [
        { dateKey: '2026-10-01', weightKg: 63 },
        { dateKey: '2026-10-05', weightKg: 62.7 },
        { dateKey: '2026-10-10', weightKg: 62.3 },
        { dateKey: '2026-10-15', weightKg: 62 },
      ],
      intakeKcalByDay: intakeFull('2026-10-01', 15, 2000),
    })
    expect(result).toBe(2500)
  })

  it('长秤就把消耗算低', () => {
    const result = derivedTdee({
      ...interval,
      weighIns: [
        { dateKey: '2026-10-01', weightKg: 61 },
        { dateKey: '2026-10-05', weightKg: 61.3 },
        { dateKey: '2026-10-10', weightKg: 61.7 },
        { dateKey: '2026-10-15', weightKg: 62 },
      ],
      intakeKcalByDay: intakeFull('2026-10-01', 15, 2000),
    })
    expect(result).toBe(1500)
  })

  it('摄入少于七天、称重少于四次或称重跨度太短都不算', () => {
    const intake = intakeFull('2026-10-01', 15, 2000)
    const insufficient = derivedTdeeEstimate({
      ...interval,
      weighIns: stableWeights,
      intakeKcalByDay: intakeFull('2026-10-01', 6, 2000),
    })
    expect(insufficient).toEqual({ value: null, intakeDays: 6, weighInCount: 4 })
    expect(
      derivedTdee({
        ...interval,
        weighIns: stableWeights.slice(0, 3),
        intakeKcalByDay: intake,
      }),
    ).toBeNull()
    expect(
      derivedTdee({
        ...interval,
        weighIns: [
          { dateKey: '2026-10-01', weightKg: 62 },
          { dateKey: '2026-10-02', weightKg: 62 },
          { dateKey: '2026-10-03', weightKg: 62 },
          { dateKey: '2026-10-04', weightKg: 62 },
        ],
        intakeKcalByDay: intake,
      }),
    ).toBeNull()
    expect(
      derivedTdee({
        ...interval,
        weighIns: stableWeights,
        intakeKcalByDay: intakeFull('2026-10-01', 6, 2000),
      }),
    ).toBeNull()
  })

  it('按显式区间分别取摄入与体重样本，不要求同日配对', () => {
    const result = derivedTdee({
      startDateKey: '2026-10-01',
      endDateKeyExclusive: '2026-10-16',
      weighIns: [
        { dateKey: '2026-09-01', weightKg: 70 },
        ...stableWeights,
        { dateKey: '2026-10-16', weightKg: 20 },
      ],
      // 摄入记录日和称重日不同，且区间外的极端值不应影响结果。
      intakeKcalByDay: { ...intakeFull('2026-10-01', 7, 2000), '2026-09-30': 1, '2026-10-16': 1 },
    })
    expect(result).toBe(2000)
  })

  it('30 天示例用七日平滑回归趋势并按 50 千卡取整', () => {
    const weights = [
      ['2026-10-06', 63.0], ['2026-10-07', 62.85], ['2026-10-12', 62.1],
      ['2026-10-13', 62.4], ['2026-10-16', 62.75], ['2026-10-17', 62.75],
      ['2026-10-19', 62.25], ['2026-10-20', 62.15], ['2026-10-21', 62.3],
      ['2026-10-25', 61.8], ['2026-10-26', 62.45], ['2026-10-27', 63.25],
      ['2026-10-28', 62.2], ['2026-10-29', 62.8], ['2026-10-30', 62.4],
      ['2026-10-31', 62.25], ['2026-11-01', 61.85], ['2026-11-02', 62.35],
      ['2026-11-03', 63.05], ['2026-11-04', 62.25],
    ].map(([dateKey, weightKg]) => ({ dateKey: String(dateKey), weightKg: Number(weightKg) }))
    const result = derivedTdeeEstimate({
      startDateKey: '2026-10-06',
      endDateKeyExclusive: '2026-11-04',
      weighIns: weights,
      intakeKcalByDay: intakeFull('2026-10-06', 29, 2323),
    })
    expect(result?.value).not.toBeNull()
    expect(result?.intakeDays).toBe(29)
    expect(result?.weighInCount).toBe(19)
    expect(result?.value).toBeGreaterThanOrEqual(2400)
    expect(result?.value).toBeLessThanOrEqual(2520)
  })

  it('切换 30 / 90 天区间后按新区间重新计算', () => {
    const weighIns = [
      { dateKey: '2026-08-07', weightKg: 64.4 },
      { dateKey: '2026-08-20', weightKg: 64.4 },
      { dateKey: '2026-09-05', weightKg: 64.4 },
      { dateKey: '2026-09-20', weightKg: 64.4 },
      { dateKey: '2026-10-06', weightKg: 64.4 },
      { dateKey: '2026-10-16', weightKg: 64.1 },
      { dateKey: '2026-10-26', weightKg: 63.9 },
      { dateKey: '2026-11-03', weightKg: 63.7 },
    ]
    const intakeKcalByDay = {
      ...Object.fromEntries(days('2026-08-07', 60).filter((_, index) => index % 4 === 0).slice(0, 14).map((day) => [day, 2172])),
      ...intakeFull('2026-10-06', 29, 2323),
    }
    const recent = derivedTdeeEstimate({
      startDateKey: '2026-10-06',
      endDateKeyExclusive: '2026-11-04',
      weighIns,
      intakeKcalByDay,
    })
    const longer = derivedTdeeEstimate({
      startDateKey: '2026-08-07',
      endDateKeyExclusive: '2026-11-04',
      weighIns,
      intakeKcalByDay,
    })
    expect(recent).not.toBeNull()
    expect(longer).not.toBeNull()
    expect(recent?.value).not.toBe(longer?.value)
    expect(recent?.intakeDays).toBe(29)
    expect(longer?.intakeDays).toBe(43)
  })

  it('排除区间结束日尚未完整的摄入和称重数据', () => {
    const result = derivedTdee({
      startDateKey: '2026-10-01',
      endDateKeyExclusive: '2026-10-15',
      weighIns: [
        { dateKey: '2026-10-01', weightKg: 63 },
        { dateKey: '2026-10-05', weightKg: 62.7 },
        { dateKey: '2026-10-10', weightKg: 62.3 },
        { dateKey: '2026-10-14', weightKg: 62 },
        { dateKey: '2026-10-15', weightKg: 60 },
      ],
      intakeKcalByDay: intakeFull('2026-10-01', 15, 2000),
    })
    // 区间结束日 10/15 的低体重与摄入都不计入。
    expect(result).toBe(2500)
  })
})

describe('称重日判断', () => {
  it('weekdayOf：周一=1、周日=7', () => {
    expect(weekdayOf('2026-10-26')).toBe(1) // 周一
    expect(weekdayOf('2026-11-01')).toBe(7) // 周日
    expect(weekdayOf('bad')).toBeNull()
  })

  it('isWeighDay 只在设好的那天为真', () => {
    expect(isWeighDay('2026-10-26', 1)).toBe(true)
    expect(isWeighDay('2026-10-27', 1)).toBe(false)
    expect(isWeighDay('2026-10-26', null)).toBe(false)
  })
})
