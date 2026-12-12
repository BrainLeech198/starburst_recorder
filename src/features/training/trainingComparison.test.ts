import { describe, expect, it } from 'vitest'
import type { HealthTraining, TrainingExerciseTag } from '@/core/db/schema'
import { compareTrainingWithHistory } from './trainingComparison'

const session = (
  id: string,
  dateKey: string,
  sets: { reps: number | null; weightKg: number | null }[],
  deletedAt: number | null = null,
  name = '卧推',
): HealthTraining => ({
  id, code: id, dateKey, time: '18:00', kind: 'strength', title: '', durationMin: null,
  kcalBurned: null, feeling: null, note: '', createdAt: 1, updatedAt: 1, deletedAt,
  exercises: [{
    id: `ex-${id}`, name, kind: 'strength', muscle: 'chest', durationMin: null,
    distanceKm: null, note: '',
    sets: sets.map((set) => ({ ...set, durationSec: null, restSec: null, rpe: null })),
  }],
})

describe('训练完成后比较', () => {
  it('只和最近一次同名动作比较，忽略软删除与当前编辑记录', () => {
    const current = session('new', '2026-11-13', [{ reps: 10, weightKg: 20 }])
    const comparison = compareTrainingWithHistory(current, [
      session('old', '2026-11-10', [{ reps: 8, weightKg: 18 }]),
      session('trash', '2026-11-12', [{ reps: 99, weightKg: 99 }], 5),
      session('new', '2026-11-13', [{ reps: 4, weightKg: 10 }]),
    ])
    expect(comparison).toEqual([{
      exerciseName: '卧推', previousDateKey: '2026-11-10',
      previousMaxReps: 8, currentMaxReps: 10,
      previousMaxLoadKg: 18, currentMaxLoadKg: 20,
    }])
  })

  it('完成后比较不把辅助重量当最大负重', () => {
    const current = session('new', '2026-11-13', [{ reps: 10, weightKg: 50 }])
    const set = current.exercises[0].sets[0]
    current.exercises[0].sets[0] = { ...set, loadMode: 'assisted' }
    expect(compareTrainingWithHistory(current, [session('old', '2026-11-10', [{ reps: 8, weightKg: 20 }])])[0])
      .toMatchObject({ currentMaxReps: 10, currentMaxLoadKg: null, previousMaxLoadKg: 20 })
  })

  it('没有记录负重时不计算负重对比', () => {
    const current = session('new', '2026-11-13', [{ reps: 10, weightKg: null }])
    const comparison = compareTrainingWithHistory(
      current,
      [session('old', '2026-11-10', [{ reps: 8, weightKg: null }])],
    )
    expect(comparison[0]).toMatchObject({ previousMaxReps: 8, currentMaxReps: 10 })
    expect(comparison[0].previousMaxLoadKg).toBeNull()
    expect(comparison[0].currentMaxLoadKg).toBeNull()
  })

  it('历史用不同写法记录同一动作也能对比，并显示标准名', () => {
    const current = session('new', '2026-11-13', [{ reps: 10, weightKg: 50 }], null, '下拉练背')
    const comparison = compareTrainingWithHistory(current, [
      session('old', '2026-11-10', [{ reps: 8, weightKg: 45 }], null, '高位下拉'),
    ])
    expect(comparison[0]).toMatchObject({
      exerciseName: '高位下拉',
      previousMaxReps: 8,
      currentMaxReps: 10,
    })
  })

  it('同一个人动作 ID 即使名称变化也会追踪到旧记录', () => {
    const tag: TrainingExerciseTag = {
      id: 'tag-crunch', name: '跪姿卷腹', kind: 'strength', muscle: 'core',
    }
    const current = session('new', '2026-11-13', [{ reps: 12, weightKg: 10 }], null, '卷腹新写法')
    current.exercises[0].tagId = tag.id
    const previous = session('old', '2026-11-10', [{ reps: 10, weightKg: 8 }], null, '跪姿卷腹')
    previous.exercises[0].tagId = tag.id
    expect(compareTrainingWithHistory(current, [previous], [tag])[0]).toMatchObject({
      exerciseName: '跪姿卷腹', previousMaxReps: 10, currentMaxReps: 12,
    })
  })
})
