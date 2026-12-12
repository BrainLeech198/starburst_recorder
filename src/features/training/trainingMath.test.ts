import { describe, expect, it } from 'vitest'
import type { HealthTraining, TrainingExercise, TrainingSet } from '@/core/db/schema'
import {
  daysBetween,
  durationOf,
  estimateTrainingKcal,
  formatDuration,
  formatVolume,
  summarizeDay,
  summarizeWeek,
  trainingLabel,
  volumeOf,
  weekRange,
  weekStartOf,
  weekdayOf,
} from './trainingMath'

function set(overrides: Partial<TrainingSet> = {}): TrainingSet {
  return { reps: null, weightKg: null, durationSec: null, restSec: null, rpe: null, ...overrides }
}

function exercise(overrides: Partial<TrainingExercise> = {}): TrainingExercise {
  return {
    id: 'ex1',
    name: '卧推',
    kind: 'strength',
    muscle: 'chest',
    sets: [],
    durationMin: null,
    distanceKm: null,
    note: '',
    ...overrides,
  }
}

function training(overrides: Partial<HealthTraining> = {}): HealthTraining {
  return {
    id: 'tr1',
    code: 'T000001',
    dateKey: '2026-11-02',
    time: '19:00',
    kind: 'strength',
    title: '',
    exercises: [],
    durationMin: null,
    kcalBurned: null,
    feeling: null,
    note: '',
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    ...overrides,
  }
}

const t = (key: string, params: Record<string, string | number> = {}) => `${key}:${JSON.stringify(params)}`

describe('容量与组数', () => {
  it('容量 = Σ 次数 × 负重，缺负重不进容量但次数照算', () => {
    const rows = [
      training({
        exercises: [
          exercise({
            sets: [
              set({ reps: 8, weightKg: 40 }),
              set({ reps: 8, weightKg: 40 }),
              set({ reps: 10 }),
            ],
          }),
        ],
      }),
    ]
    expect(volumeOf(rows)).toBe(640)
    expect(summarizeDay(rows)).toMatchObject({
      sessions: 1,
      totalSets: 3,
      totalReps: 26,
      volumeKg: 640,
      volumeSets: 2,
    })
  })

  it('辅助、自重计组和次数，不进日周外部负重容量；旧记录维持原义', () => {
    const rows = [training({ exercises: [exercise({ sets: [
      set({ reps: 10, weightKg: 50, loadMode: 'assisted' }),
      set({ reps: 10, weightKg: 15, loadMode: 'bodyweight' }),
      set({ reps: 5, weightKg: 20, loadMode: 'weighted' }),
      set({ reps: 4, weightKg: 10 }),
    ] })] })]
    expect(summarizeDay(rows)).toMatchObject({ totalSets: 4, totalReps: 29, volumeKg: 140, volumeSets: 2 })
    expect(summarizeWeek(rows, '2026-11-02', '2026-11-02')).toMatchObject({ volumeKg: 140, volumeSets: 2 })
  })

  it('无负重记录时容量组数为零，不把缺失当作零公斤训练量', () => {
    const rows = [training({ exercises: [exercise({ sets: [set({ reps: 10 })] })] })]
    expect(summarizeDay(rows)).toMatchObject({ totalReps: 10, volumeKg: 0, volumeSets: 0 })
  })

  it('空组不计，回收站里的记录不计', () => {
    const rows = [
      training({
        exercises: [exercise({ sets: [set(), set({ reps: 5, weightKg: 20 })] })],
      }),
      training({
        id: 'tr2',
        deletedAt: 100,
        exercises: [exercise({ sets: [set({ reps: 10, weightKg: 100 })] })],
      }),
    ]
    expect(summarizeDay(rows)).toMatchObject({ sessions: 1, totalSets: 2, volumeKg: 100 })
  })
})

describe('时长', () => {
  it('整场时长优先', () => {
    const rows = [
      training({ durationMin: 50, exercises: [exercise({ durationMin: 10, sets: [set()] })] }),
    ]
    expect(durationOf(rows[0])).toBe(50)
  })

  it('整场为空时累加各动作时长', () => {
    const row = training({
      exercises: [exercise({ durationMin: 15 }), exercise({ id: 'ex2', durationMin: 25 })],
    })
    expect(durationOf(row)).toBe(40)
  })

  it('再为空时按每组秒数换算并四舍五入', () => {
    const row = training({
      exercises: [
        exercise({
          sets: [set({ durationSec: 100 }), set({ durationSec: 110 }), set({ durationSec: 100 })],
        }),
      ],
    })
    expect(durationOf(row)).toBe(5)
  })
})

describe('周范围与断档', () => {
  it('周一是一周起点，周日归到前一个周一', () => {
    expect(weekdayOf('2026-10-26')).toBe(1)
    expect(weekStartOf('2026-10-26')).toBe('2026-10-26')
    expect(weekStartOf('2026-11-01')).toBe('2026-10-26')
    expect(weekRange('2026-11-02')).toEqual({ from: '2026-11-02', to: '2026-11-08' })
  })

  it('gapDays：今天 / 昨天 / 从未', () => {
    const today = '2026-11-02'
    expect(summarizeWeek([training({ dateKey: today })], '2026-11-02', today).gapDays).toBe(0)
    expect(summarizeWeek([training({ dateKey: '2026-11-01' })], '2026-11-02', today).gapDays).toBe(1)
    expect(summarizeWeek([], '2026-11-02', today).gapDays).toBe(-1)
  })

  it('跨月天数差按日历算', () => {
    expect(daysBetween('2026-10-30', '2026-11-02')).toBe(3)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
  })

  it('本周与上周分开统计，部位按出现次数计数', () => {
    const rows = [
      training({
        dateKey: '2026-11-02',
        exercises: [
          exercise({ sets: [set({ reps: 10, weightKg: 50 })], muscle: 'chest' }),
          exercise({ id: 'ex2', sets: [set({ reps: 10, weightKg: 30 })], muscle: 'chest' }),
        ],
      }),
      training({
        id: 'tr2',
        dateKey: '2026-11-03',
        exercises: [exercise({ id: 'ex3', muscle: 'back', sets: [set({ reps: 5, weightKg: 60 })] })],
      }),
      training({
        id: 'tr3',
        dateKey: '2026-10-27',
        exercises: [exercise({ id: 'ex4', sets: [set({ reps: 10, weightKg: 20 })] })],
      }),
    ]
    const summary = summarizeWeek(rows, '2026-11-02', '2026-11-04')
    expect(summary).toMatchObject({
      sessions: 2,
      days: 2,
      volumeKg: 1100,
      previousVolumeKg: 200,
      volumeSets: 3,
      previousVolumeSets: 1,
    })
    expect(summary.muscleCount).toEqual({ chest: 2, back: 1 })
  })
})

describe('展示格式', () => {
  it('标题兜底到第一个动作名', () => {
    expect(trainingLabel(training({ title: ' 推日 ' }))).toBe('推日')
    expect(trainingLabel(training({ exercises: [exercise({ name: '深蹲' })] }))).toBe('深蹲')
    expect(trainingLabel(training())).toBe('')
  })

  it('容量超过一千加千位分隔', () => {
    expect(formatVolume(640)).toBe('640 kg')
    expect(formatVolume(12_345.6)).toBe('12,345.6 kg')
  })

  it('时长超过一小时拆成小时与分钟', () => {
    expect(formatDuration(45, t)).toBe('training.minutesShort:{"n":45}')
    expect(formatDuration(80, t)).toBe('training.hoursMinutes:{"h":1,"m":20}')
  })
})

describe('消耗大卡估算', () => {
  it('没体重或没时长返回 null', () => {
    expect(estimateTrainingKcal(training({ durationMin: 60 }), null)).toBeNull()
    expect(estimateTrainingKcal(training({ durationMin: 60 }), 0)).toBeNull()
    expect(estimateTrainingKcal(training({ durationMin: null }), 70)).toBeNull()
  })

  it('无动作时按训练类型默认 MET 算：MET × 体重 × 小时', () => {
    // strength 默认 MET 5.0，70kg × 1h = 350
    expect(estimateTrainingKcal(training({ kind: 'strength', durationMin: 60 }), 70)).toBe(350)
    // cardio 默认 MET 6.0，70kg × 0.5h = 210
    expect(estimateTrainingKcal(training({ kind: 'cardio', durationMin: 30 }), 70)).toBe(210)
  })

  it('动作库命中用动作 MET，跑步 9.8 MET × 70kg × 0.5h ≈ 343', () => {
    const row = training({
      kind: 'cardio',
      durationMin: 30,
      exercises: [exercise({ name: '跑步', kind: 'cardio' })],
    })
    expect(estimateTrainingKcal(row, 70)).toBe(343)
  })

  it('别名写法也能命中动作 MET：跑步机按跑步 9.8 算', () => {
    const row = training({
      kind: 'cardio',
      durationMin: 30,
      exercises: [exercise({ name: '跑步机', kind: 'cardio' })],
    })
    expect(estimateTrainingKcal(row, 70)).toBe(343)
  })

  it('每个动作都填时长时按时长加权 MET', () => {
    // 卧推 MET 5（20min）+ 跑步 MET 9.8（40min），加权 MET=(5×20+9.8×40)/60≈8.2，×70×1h≈574
    const row = training({
      durationMin: 60,
      exercises: [
        exercise({ name: '卧推', kind: 'strength', durationMin: 20 }),
        exercise({ id: 'ex2', name: '跑步', kind: 'cardio', durationMin: 40 }),
      ],
    })
    expect(estimateTrainingKcal(row, 70)).toBe(574)
  })

  it('有动作没填时长时改等权平均，不瞎猜权重', () => {
    // 卧推 5 + 跑步 9.8 等权 = 7.4，×70×1h≈518
    const row = training({
      durationMin: 60,
      exercises: [
        exercise({ name: '卧推', kind: 'strength', durationMin: 20 }),
        exercise({ id: 'ex2', name: '跑步', kind: 'cardio' }),
      ],
    })
    expect(estimateTrainingKcal(row, 70)).toBe(518)
  })
})
