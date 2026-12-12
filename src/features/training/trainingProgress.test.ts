import { describe, expect, it } from 'vitest'
import type { HealthTraining, TrainingExercise, TrainingExerciseTag } from '@/core/db/schema'
import { exerciseProgressOf } from './trainingProgress'

function exercise(sets: TrainingExercise['sets'], name = '俯卧撑'): TrainingExercise {
  return {
    id: 'ex1', name, kind: 'strength', muscle: 'chest', sets,
    durationMin: null, distanceKm: null, note: '',
  }
}

function training(dateKey: string, sets: TrainingExercise['sets'], name = '俯卧撑'): HealthTraining {
  return {
    id: dateKey, code: dateKey, dateKey, time: '', kind: 'strength', title: '',
    exercises: [exercise(sets, name)], durationMin: null, kcalBurned: null, feeling: null, note: '',
    createdAt: 1, updatedAt: 1, deletedAt: null,
  }
}

describe('动作进步回顾', () => {
  it('辅助重量不成为动作最大负重或容量，切换模式不判为平台期', () => {
    const set = { reps: 10, weightKg: 50, durationSec: null, restSec: null, rpe: null }
    const progress = exerciseProgressOf([
      training('2026-11-01', [set]),
      training('2026-11-02', [{ ...set, loadMode: 'assisted' }]),
      training('2026-11-03', [{ ...set, loadMode: 'assisted' }]),
    ])[0]
    expect(progress.points[0]).toMatchObject({ reps: 10, loadKg: null, volumeKg: null })
    expect(progress.points[2]).toMatchObject({ loadKg: 50, volumeKg: 500 })
    expect(progress.plateau).toBe(false)
  })

  it('最多留最近八次，并且三次连续完全相同才提示平台期', () => {
    const rows = Array.from({ length: 9 }, (_, index) =>
      training(`2026-11-${String(index + 1).padStart(2, '0')}`, [
        { reps: 10, weightKg: null, durationSec: null, restSec: null, rpe: null },
      ]),
    )
    const progress = exerciseProgressOf(rows)[0]
    expect(progress.points).toHaveLength(8)
    expect(progress.plateau).toBe(true)
    expect(progress.points[0].reps).toBe(10)
    expect(progress.points[0].volumeKg).toBeNull()
  })

  it('不同重量仍作为不同表现；回收站记录不参与', () => {
    const rows = [
      training('2026-11-01', [{ reps: 10, weightKg: 20, durationSec: null, restSec: null, rpe: null }]),
      training('2026-11-02', [{ reps: 10, weightKg: 22.5, durationSec: null, restSec: null, rpe: null }]),
      { ...training('2026-11-03', [{ reps: 10, weightKg: 22.5, durationSec: null, restSec: null, rpe: null }]), deletedAt: 4 },
    ]
    const progress = exerciseProgressOf(rows)[0]
    expect(progress.plateau).toBe(false)
    expect(progress.points.map((point) => point.volumeKg)).toEqual([225, 200])
  })

  it('不同写法命中同一标准动作时合并到同一条曲线', () => {
    const rows = [
      training('2026-11-01', [{ reps: 8, weightKg: 60, durationSec: null, restSec: null, rpe: null }], '高位下拉'),
      training('2026-11-02', [{ reps: 10, weightKg: 55, durationSec: null, restSec: null, rpe: null }], '下拉练背'),
      training('2026-11-03', [{ reps: 9, weightKg: 58, durationSec: null, restSec: null, rpe: null }], 'pulldown'),
    ]
    const progress = exerciseProgressOf(rows)
    expect(progress).toHaveLength(1)
    expect(progress[0].name).toBe('高位下拉')
    expect(progress[0].points.map((point) => point.reps)).toEqual([9, 10, 8])
  })

  it('旧记录按库名接入个人动作标签，之后由稳定 ID 继续追踪', () => {
    const tag: TrainingExerciseTag = {
      id: 'tag-rope', name: '跪姿卷腹', kind: 'strength', muscle: 'core',
    }
    const legacy = training('2026-11-01', [
      { reps: 8, weightKg: null, durationSec: null, restSec: null, rpe: null },
    ], '跪姿卷腹')
    const tagged = training('2026-11-02', [
      { reps: 10, weightKg: null, durationSec: null, restSec: null, rpe: null },
    ], '跪姿绳索卷腹')
    tagged.exercises[0].tagId = tag.id
    const progress = exerciseProgressOf([legacy, tagged], [tag])
    expect(progress).toHaveLength(1)
    expect(progress[0]).toMatchObject({ name: '跪姿卷腹' })
    expect(progress[0].points.map((point) => point.reps)).toEqual([10, 8])
  })
})
