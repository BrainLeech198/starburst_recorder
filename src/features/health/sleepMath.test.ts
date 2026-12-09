import { describe, expect, test } from 'vitest'
import {
  sleepMinutes,
  nightSleepMinutes,
  sleepNapStats,
  sleepParts,
  sleepTimelineSegments,
  sleepWakeEndTime,
  sleepWakeStats,
  sortNaps,
  sortWakeEvents,
} from './sleepMath'

describe('sleepMinutes', () => {
  test('跨零点的觉自动加 24 小时', () => {
    expect(sleepMinutes('23:10', '07:00')).toBe(470)
  })

  test('同一天内的觉直接相减', () => {
    expect(sleepMinutes('01:00', '09:00')).toBe(480)
  })

  test('就寝等于起床算 0 分钟，不猜成 24 小时', () => {
    expect(sleepMinutes('22:30', '22:30')).toBe(0)
  })

  test('边界：零点后一分钟', () => {
    expect(sleepMinutes('00:00', '00:01')).toBe(1)
    expect(sleepMinutes('23:59', '00:00')).toBe(1)
  })
})

describe('nightSleepMinutes', () => {
  const base = {
    bedtime: '00:18',
    wakeTime: '09:30',
    deepMinutes: null as number | null,
    lightMinutes: null as number | null,
    remMinutes: null as number | null,
    wakeEvents: [{ time: '07:46', minutes: 68 }],
    wakeCount: 1,
    wakeMinutes: 68,
  }

  test('分期齐全时总睡眠严格等于深睡、浅睡和 REM 之和', () => {
    expect(
      nightSleepMinutes({ ...base, deepMinutes: 125, lightMinutes: 301, remMinutes: 56 }),
    ).toBe(482)
  })

  test('分期不全时从在床时长扣除逐条夜醒', () => {
    expect(nightSleepMinutes({ ...base, deepMinutes: 125 })).toBe(484)
  })

  test('旧记录没有逐条事件时使用累计清醒分钟', () => {
    expect(nightSleepMinutes({ ...base, wakeEvents: [], wakeMinutes: 45 })).toBe(507)
  })

  test('清醒时间不会把睡眠时长扣成负数', () => {
    expect(nightSleepMinutes({ ...base, wakeEvents: [], wakeMinutes: 900 })).toBe(0)
  })
})

describe('sleepTimelineSegments', () => {
  test('按就寝时刻定位跨零点分期与夜醒，并避免清醒重复绘制', () => {
    expect(
      sleepTimelineSegments({
        bedtime: '23:10',
        wakeTime: '07:00',
        stageEvents: [
          { start: '23:10', end: '01:00', stage: 'deep' },
          { start: '01:00', end: '01:20', stage: 'awake' },
          { start: '01:20', end: '07:00', stage: 'light' },
        ],
        wakeEvents: [{ time: '01:00', minutes: 20 }],
      }),
    ).toEqual([
      { stage: 'deep', startMin: 0, durationMin: 110 },
      { stage: 'awake', startMin: 110, durationMin: 20 },
      { stage: 'light', startMin: 130, durationMin: 340 },
    ])
  })

  test('只有夜醒时也能显示精准时间段', () => {
    expect(
      sleepTimelineSegments({
        bedtime: '00:18',
        wakeTime: '09:30',
        wakeEvents: [{ time: '07:46', minutes: 68 }],
      }),
    ).toEqual([{ stage: 'awake', startMin: 448, durationMin: 68 }])
  })
})

describe('sleepParts', () => {
  test('拆成小时与分钟', () => {
    expect(sleepParts(470)).toEqual({ h: 7, m: 50 })
    expect(sleepParts(0)).toEqual({ h: 0, m: 0 })
    expect(sleepParts(60)).toEqual({ h: 1, m: 0 })
  })

  test('负数按 0 处理，小数四舍五入', () => {
    expect(sleepParts(-5)).toEqual({ h: 0, m: 0 })
    expect(sleepParts(59.6)).toEqual({ h: 1, m: 0 })
  })
})

describe('sleepWakeEndTime', () => {
  test('显示夜醒结束时刻，并在跨零点时回到次日', () => {
    expect(sleepWakeEndTime('07:46', 68)).toBe('08:54')
    expect(sleepWakeEndTime('23:40', 30)).toBe('00:10')
    expect(sleepWakeEndTime('03:15', 0)).toBe('03:15')
  })
})

describe('sortWakeEvents', () => {
  test('跨零点的凌晨醒来排在入睡之后的末尾', () => {
    const sorted = sortWakeEvents(
      [
        { time: '03:10', minutes: 5 },
        { time: '23:40', minutes: 2 },
        { time: '01:20', minutes: 8 },
      ],
      '23:00',
    )
    expect(sorted.map((event) => event.time)).toEqual(['23:40', '01:20', '03:10'])
  })
})

describe('sleepWakeStats', () => {
  test('有逐条事件时按事件汇总次数与分钟', () => {
    expect(
      sleepWakeStats({
        wakeEvents: [
          { time: '01:20', minutes: 5 },
          { time: '03:40', minutes: 12 },
        ],
        wakeCount: 9,
        wakeMinutes: 99,
      }),
    ).toEqual({ count: 2, minutes: 17 })
  })

  test('没有事件时退回旧记录里的次数与分钟', () => {
    expect(sleepWakeStats({ wakeEvents: [], wakeCount: 2, wakeMinutes: 0 })).toEqual({
      count: 2,
      minutes: 0,
    })
    expect(sleepWakeStats({})).toEqual({ count: null, minutes: null })
  })
})

describe('白日小憩', () => {
  test('按开始时刻排序，不依赖录入顺序', () => {
    const sorted = sortNaps([
      { start: '17:10', end: '17:30' },
      { start: '12:30', end: '13:10' },
      { start: '15:00', end: '15:20' },
    ])
    expect(sorted.map((nap) => nap.start)).toEqual(['12:30', '15:00', '17:10'])
  })

  test('汇总次数与总分钟，倒置或跨零点的时段按 0 分算', () => {
    expect(
      sleepNapStats([
        { start: '13:00', end: '13:40' },
        { start: '17:10', end: '17:30' },
      ]),
    ).toEqual({ count: 2, minutes: 60 })
    expect(sleepNapStats([{ start: '13:00', end: '12:00' }])).toEqual({
      count: 1,
      minutes: 0,
    })
    expect(sleepNapStats([])).toEqual({ count: 0, minutes: 0 })
    expect(sleepNapStats(undefined)).toEqual({ count: 0, minutes: 0 })
  })
})
