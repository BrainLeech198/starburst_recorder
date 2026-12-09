import { describe, expect, it } from 'vitest'
import type { WeighIn } from '@/core/db/schema'
import {
  bmiValue,
  healthRangeSummary,
  intakeReviewKey,
  midnightPercent,
  offsetFromMidnight,
  profileWeighIns,
  sleepBarColor,
  sleepBarLayout,
  sleepBarScore,
  sleepReviewKey,
  sleepWakeMessage,
  trendPoints,
  trendWeighIns,
  upsertWeighIn,
  weightReviewKey,
  weightTrendStats,
} from './healthViz'

function weight(dateKey: string, value: number): WeighIn {
  return { dateKey, weightKg: value, createdAt: 0 }
}

describe('体重趋势', () => {
  it('只取区间内、按日期升序', () => {
    const list = [
      weight('2026-10-01', 61),
      weight('2026-10-27', 62),
      weight('2026-10-26', 62.5),
      weight('2026-10-28', 61.8),
    ]
    expect(trendWeighIns(list, 3, '2026-10-28').map((item) => item.dateKey)).toEqual([
      '2026-10-26',
      '2026-10-27',
      '2026-10-28',
    ])
    expect(trendWeighIns(list, 30, '2026-10-28').map((item) => item.dateKey)).toEqual([
      '2026-10-01',
      '2026-10-26',
      '2026-10-27',
      '2026-10-28',
    ])
    expect(trendWeighIns(list, 'all', '2026-10-28').map((item) => item.dateKey)).toEqual([
      '2026-10-01',
      '2026-10-26',
      '2026-10-27',
      '2026-10-28',
    ])
  })

  it('把档案当前体重补成缺失的称重历史点', () => {
    const weightAt = new Date(2026, 10, 21, 8).getTime()
    expect(
      profileWeighIns({
        weightKg: 61.8,
        weightAt,
        weighIns: [weight('2026-11-20', 62)],
      }),
    ).toEqual([
      { dateKey: '2026-11-21', weightKg: 61.8, createdAt: weightAt },
      weight('2026-11-20', 62),
    ])
  })

  it('同一天保存体重时替换旧值并维持日期倒序', () => {
    expect(
      upsertWeighIn(
        [weight('2026-11-20', 62), weight('2026-11-19', 62.2)],
        weight('2026-11-20', 61.8),
      ),
    ).toEqual([weight('2026-11-20', 61.8), weight('2026-11-19', 62.2)])
  })

  it('近7天包含起始日和今天，30天切换使用对应日历边界', () => {
    const list = [
      weight('2026-09-25', 63),
      weight('2026-10-25', 62.8),
      weight('2026-11-16', 62.6),
      weight('2026-11-17', 62.5),
      weight('2026-11-23', 62.3),
      weight('2026-11-24', 62.2),
    ]

    expect(trendWeighIns(list, 7, '2026-11-23').map((item) => item.dateKey)).toEqual([
      '2026-11-17',
      '2026-11-23',
    ])
    expect(trendWeighIns(list, 30, '2026-11-23').map((item) => item.dateKey)).toEqual([
      '2026-10-25',
      '2026-11-16',
      '2026-11-17',
      '2026-11-23',
    ])
  })

  it('健康概览可统一排除尚未结束的今天', () => {
    const list = [
      weight('2026-10-26', 62),
      weight('2026-10-27', 62),
      weight('2026-10-28', 62),
      weight('2026-10-29', 62),
    ]
    expect(trendWeighIns(list, 3, '2026-10-28', { excludeToday: true }).map((item) => item.dateKey))
      .toEqual(['2026-10-26', '2026-10-27'])
  })

  it('未来日期不画进趋势', () => {
    expect(trendWeighIns([weight('2026-10-29', 62)], 7, '2026-10-28')).toHaveLength(0)
  })

  it('今天的称重进入趋势，全部区间包含所有已留存日期', () => {
    const list = [
      weight('2026-10-01', 63),
      weight('2026-10-27', 62),
      weight('2026-10-28', 61.8),
      weight('2026-10-29', 61.7),
    ]
    expect(trendWeighIns(list, 3, '2026-10-28').map((item) => item.dateKey)).toEqual([
      '2026-10-27',
      '2026-10-28',
    ])
    expect(trendWeighIns(list, 90, '2026-10-28').map((item) => item.dateKey)).toEqual([
      '2026-10-01',
      '2026-10-27',
      '2026-10-28',
    ])
  })

  it('把旧档案里的当前体重补成缺失的历史点', () => {
    const weightAt = new Date(2026, 10, 21, 8).getTime()
    expect(
      profileWeighIns({
        weightKg: 61.8,
        weightAt,
        weighIns: [weight('2026-11-20', 62)],
      }),
    ).toEqual([
      { dateKey: '2026-11-21', weightKg: 61.8, createdAt: weightAt },
      weight('2026-11-20', 62),
    ])
  })

  it('同一天再次称重时替换旧点，并按日期倒序保留', () => {
    expect(
      upsertWeighIn(
        [weight('2026-11-20', 62), weight('2026-11-19', 62.2)],
        weight('2026-11-20', 61.8),
      ),
    ).toEqual([weight('2026-11-20', 61.8), weight('2026-11-19', 62.2)])
  })

  it('单点落在正中；值全相同给一条中线', () => {
    expect(trendPoints([62], 100, 60, 10).points).toEqual([{ x: 50, y: 30 }])
    const flat = trendPoints([62, 62, 62], 100, 60, 10)
    flat.points.forEach((point) => expect(point.y).toBeCloseTo(30))
  })

  it('高点在上、低点在下', () => {
    const { points } = trendPoints([60, 64], 100, 60, 10)
    expect(points[0].y).toBeGreaterThan(points[1].y)
    expect(points[1].x).toBe(90)
  })

  it('摘要取首尾差、平均与高低，顺序打乱也不影响', () => {
    const stats = weightTrendStats([
      weight('2026-10-20', 63),
      weight('2026-10-01', 64),
      weight('2026-10-10', 62),
    ])
    expect(stats).not.toBeNull()
    expect(stats!.latest).toBe(63)
    expect(stats!.first).toBe(64)
    expect(stats!.delta).toBe(-1)
    expect(stats!.min).toBe(62)
    expect(stats!.max).toBe(64)
    expect(stats!.average).toBe(63)
    expect(stats!.spanDays).toBe(19)
    expect(stats!.weekly).toBeLessThan(0)
    expect(stats!.weekly).not.toBeNull()
  })

  it('今天的真实称重值计入统计，平均值按原始记录计算', () => {
    const completed = [
      weight('2026-11-20', 62.8),
      weight('2026-11-21', 62.9),
      weight('2026-11-22', 63.1),
    ]
    const stats = weightTrendStats([...completed, weight('2026-11-23', 62.3)])

    expect(stats?.latest).toBe(62.3)
    expect(stats?.average).toBe(62.77)
  })

  it('折线统计保留每笔记录的原始值，不平滑或排除突变点', () => {
    const raw = [
      weight('2026-10-01', 62),
      weight('2026-10-02', 62),
      weight('2026-10-03', 62),
      weight('2026-10-04', 64.5),
      weight('2026-10-05', 62),
      weight('2026-10-06', 62),
      weight('2026-10-07', 62),
    ]
    const stats = weightTrendStats(raw)
    expect(stats?.latest).toBe(62)
    expect(stats?.min).toBe(62)
    expect(stats?.max).toBe(64.5)
    expect(stats?.average).toBe(62.36)
    expect(raw.find((item) => item.dateKey === '2026-10-04')?.weightKg).toBe(64.5)
  })

  it('只有一个点或同一天多次称重时不给周均', () => {
    expect(weightTrendStats([weight('2026-10-01', 62)])!.weekly).toBeNull()
    expect(weightTrendStats([weight('2026-10-01', 62)])!.spanDays).toBe(0)
  })

  it('空列表没有摘要', () => {
    expect(weightTrendStats([])).toBeNull()
  })

  it('BMI 按身高折算，身高缺失时返回 null', () => {
    expect(bmiValue(63, 170)).toBe(21.8)
    expect(bmiValue(63, null)).toBeNull()
    expect(bmiValue(0, 170)).toBeNull()
  })
})

describe('区间健康概览', () => {
  it('按天合并摄入再算日均，蛋白按天判断达标', () => {
    const summary = healthRangeSummary({
      intakes: [
        { dateKey: '2026-10-01', kcal: 800, protein: 60 },
        { dateKey: '2026-10-01', kcal: 700, protein: 50 },
        { dateKey: '2026-10-02', kcal: 1800, protein: 90 },
      ],
      sleeps: [
        {
          bedtime: '23:00', wakeTime: '07:00', deepMinutes: null, lightMinutes: null,
          remMinutes: null, wakeEvents: [], wakeCount: null, wakeMinutes: null,
        },
        {
          bedtime: '00:30', wakeTime: '06:30', deepMinutes: null, lightMinutes: null,
          remMinutes: null, wakeEvents: [], wakeCount: null, wakeMinutes: null,
        },
      ],
      proteinTarget: 100,
    })
    expect(summary.intakeDays).toBe(2)
    expect(summary.avgKcal).toBe(1650)
    expect(summary.proteinDays).toBe(2)
    expect(summary.proteinHitDays).toBe(1)
    expect(summary.sleepNights).toBe(2)
    expect(summary.avgSleepMinutes).toBe(420)
    expect(summary.wakeNights).toBe(0)
  })

  it('区间平均睡眠按分期合计和夜醒扣除口径统计', () => {
    const summary = healthRangeSummary({
      intakes: [],
      sleeps: [
        {
          bedtime: '00:18', wakeTime: '09:30', deepMinutes: 125, lightMinutes: 301,
          remMinutes: 56, wakeEvents: [{ time: '07:46', minutes: 68 }],
          wakeCount: 1, wakeMinutes: 68,
        },
        {
          bedtime: '23:00', wakeTime: '07:00', deepMinutes: null, lightMinutes: null,
          remMinutes: null, wakeEvents: [{ time: '03:00', minutes: 30 }],
          wakeCount: 1, wakeMinutes: 30,
        },
      ],
      proteinTarget: null,
    })
    expect(summary.avgSleepMinutes).toBe(466)
  })

  it('没有记录时不给平均值，也不虚报蛋白天数', () => {
    const summary = healthRangeSummary({ intakes: [], sleeps: [], proteinTarget: 100 })
    expect(summary.avgKcal).toBeNull()
    expect(summary.avgSleepMinutes).toBeNull()
    expect(summary.proteinDays).toBe(0)
    expect(summary.proteinHitDays).toBe(0)
  })
})

describe('睡眠条', () => {
  it('0 点是正中间，左右各 24 小时是端点', () => {
    expect(midnightPercent(0)).toBe(50)
    expect(midnightPercent(-1440)).toBe(0)
    expect(midnightPercent(1440)).toBe(100)
    expect(offsetFromMidnight('23:00')).toBe(-60)
    expect(offsetFromMidnight('07:00')).toBe(420)
  })

  it('23:00→07:00 是从零点左边到右边', () => {
    const bar = sleepBarLayout('23:00', '07:00', '22:30', '06:30')
    expect(bar.startPct).toBeCloseTo(47.92, 1)
    expect(bar.endPct).toBeCloseTo(64.58, 1)
    expect(bar.durationMin).toBe(480)
    expect(bar.idealStartPct).toBeLessThan(bar.startPct)
  })

  it('半夜之后入睡也落在零点右边', () => {
    const bar = sleepBarLayout('01:00', '09:00', '23:00', '07:00')
    expect(bar.startPct).toBeCloseTo(52.08, 1)
    expect(bar.endPct).toBeCloseTo(68.75, 1)
  })

  it('以起床归属日定位前一日入睡，范围覆盖前日零点到次日零点', () => {
    const bar = sleepBarLayout('10:00', '07:00', '23:00', '07:00')
    expect(bar.startPct).toBeCloseTo(20.83, 1)
    expect(bar.endPct).toBeCloseTo(64.58, 1)
    expect(bar.durationMin).toBe(21 * 60)
  })

  it('个人理想作息也按前一日入睡定位', () => {
    const bar = sleepBarLayout('10:00', '18:00', '10:00', '07:00')
    expect(bar.idealStartPct).toBeCloseTo(20.83, 1)
    expect(bar.idealEndPct).toBeCloseTo(64.58, 1)
  })

  it('白天补觉一直睡到下午也不会被截断', () => {
    const bar = sleepBarLayout('10:00', '18:00', '23:00', '07:00')
    expect(bar.startPct).toBeCloseTo(70.83, 1)
    expect(bar.endPct).toBeCloseTo(87.5, 1)
  })
})

describe('睡眠条颜色评分', () => {
  it('作息贴合理想时间且时长充足时偏绿', () => {
    const score = sleepBarScore({
      durationMin: 480,
      idealDurationMin: 480,
      bedtime: '23:00',
      idealBedtime: '23:00',
      wakeCount: 0,
      wakeMinutes: 0,
      quality: 5,
    })
    expect(score).toBe(100)
    expect(sleepBarColor(score)).toBe('hsl(120 72% 45%)')
  })

  it('短睡、偏离理想入睡时间且夜醒较多时偏红', () => {
    const score = sleepBarScore({
      durationMin: 240,
      idealDurationMin: 480,
      bedtime: '03:00',
      idealBedtime: '23:00',
      wakeCount: 4,
      wakeMinutes: 50,
      quality: 1,
    })
    expect(score).toBeLessThan(25)
    expect(sleepBarColor(score)).toMatch(/^hsl\([0-2]\d 72% 45%\)$/)
  })

  it('未提供的自评和夜醒信息不计为差评', () => {
    expect(sleepBarScore({
      durationMin: 480,
      idealDurationMin: 480,
      bedtime: '23:00',
      idealBedtime: '23:00',
    })).toBe(100)
  })
})

describe('卡片小评价', () => {
  it('摄入按目标比例分档', () => {
    expect(intakeReviewKey(0, 2000)).toBeNull()
    expect(intakeReviewKey(1000, 2000)).toBe('review.intakeLight')
    expect(intakeReviewKey(1900, 2000)).toBe('review.intakeGood')
    expect(intakeReviewKey(2100, 2000)).toBe('review.intakeGood')
    expect(intakeReviewKey(2500, 2000)).toBe('review.intakeOver')
    expect(intakeReviewKey(3200, 2000)).toBe('review.intakeWayOver')
    expect(intakeReviewKey(1800, null)).toBe('review.intakeGood')
    // 热量达标时看蛋白：蛋白差太多会单独提醒，蛋白够了给更具体的肯定
    expect(intakeReviewKey(1900, 2000, 50, 100)).toBe('review.intakeLowProtein')
    expect(intakeReviewKey(1900, 2000, 110, 100)).toBe('review.intakeProteinHit')
    expect(intakeReviewKey(2500, 2000, 20, 100)).toBe('review.intakeOver')
  })

  it('体重按最近两次的变化分档', () => {
    expect(weightReviewKey([])).toBeNull()
    expect(weightReviewKey([weight('2026-10-01', 62)])).toBe('review.weightFirst')
    expect(weightReviewKey([weight('2026-10-01', 62), weight('2026-10-08', 61.5)]))
      .toBe('review.weightDown')
    expect(weightReviewKey([weight('2026-10-01', 62), weight('2026-10-08', 63)]))
      .toBe('review.weightUp')
    expect(weightReviewKey([weight('2026-10-01', 62), weight('2026-10-08', 62.1)]))
      .toBe('review.weightFlat')
    // 隔天就波动 0.3 kg 以上：先当成水分，不当作真趋势
    expect(weightReviewKey([weight('2026-10-07', 62), weight('2026-10-08', 62.4)]))
      .toBe('review.weightFluctuation')
  })

  it('睡眠按时长与质量分档', () => {
    expect(sleepReviewKey(0, null)).toBeNull()
    expect(sleepReviewKey(300, null)).toBe('review.sleepShort')
    expect(sleepReviewKey(480, 5)).toBe('review.sleepGreat')
    expect(sleepReviewKey(480, 1)).toBe('review.sleepGood')
    expect(sleepReviewKey(480, null)).toBe('review.sleepGood')
    expect(sleepReviewKey(600, null)).toBe('review.sleepLong')
    // 夜醒优先于时长/质量：频繁夜醒提示被切碎，偶尔醒一次单独提醒
    expect(sleepReviewKey(480, null, 1, 5)).toBe('review.sleepWoken')
    expect(sleepReviewKey(480, null, 3, 10)).toBe('review.sleepFragmented')
    expect(sleepReviewKey(480, null, 1, 40)).toBe('review.sleepFragmented')
  })

  it('夜醒文案按记了次数还是分钟组合', () => {
    expect(sleepWakeMessage(null, null)).toBeNull()
    expect(sleepWakeMessage(2, 15)).toEqual({
      key: 'health.sleepWakeLine',
      params: { n: 2, m: 15 },
    })
    expect(sleepWakeMessage(1, null)).toEqual({
      key: 'health.sleepWakeCountLine',
      params: { n: 1 },
    })
    expect(sleepWakeMessage(null, 0)).toEqual({
      key: 'health.sleepWakeMinutesLine',
      params: { m: 0 },
    })
  })
})
