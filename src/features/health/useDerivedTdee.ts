/**
 * 推算 TDEE 的数据收集：把「每天摄入热量 + 称重历史」凑齐，交给 healthMath 的 derivedTdee。
 * 纯查询，不含界面；健康页和称重卡都用它。
 */
import { useLiveQuery } from '@/core/db/live'
import type { HealthProfile } from '@/core/db/schema'
import { shiftDay, todayKey } from '@/core/utils/dateKey'
import { intakesBetween } from './healthRepo'
import {
  DERIVED_TDEE_REFERENCE_DAYS,
  minimumPlausibleTdee,
  recentDominantDerivedTdeeEstimate,
} from './healthMath'

export function useDerivedTdee(profile: HealthProfile | undefined): number | null | undefined {
  return useLiveQuery(async () => {
    const weighIns = profile?.weighIns ?? []
    if (weighIns.length < 2) return null
    const today = todayKey()
    const startDateKey = shiftDay(today, -DERIVED_TDEE_REFERENCE_DAYS)
    const intakeKcalByDay: Record<string, number> = {}
    for (const intake of await intakesBetween(startDateKey, today)) {
      intakeKcalByDay[intake.dateKey] = (intakeKcalByDay[intake.dateKey] ?? 0) + intake.kcal
    }
    return recentDominantDerivedTdeeEstimate({
      weighIns,
      intakeKcalByDay,
      endDateKeyExclusive: today,
      minimumTdee: minimumPlausibleTdee(profile, weighIns, today),
    })?.value ?? null
  }, [profile?.weighIns, profile?.updatedAt])
}
