import { describe, expect, it } from 'vitest'
import type { HealthTraining, TrainingExercise, TrainingExerciseTag } from '@/core/db/schema'
import {
  exerciseIdentityOf,
  exerciseTagOf,
  legacyExerciseTagsFromTrainings,
  tagTrainingExercises,
} from './exerciseTags'

const customTag: TrainingExerciseTag = {
  id: 'tag-crunch',
  name: '跪姿卷腹',
  kind: 'strength',
  muscle: 'core',
}

function exercise(name: string, tagId?: string): TrainingExercise {
  return {
    id: 'exercise-1',
    ...(tagId ? { tagId } : {}),
    name,
    kind: 'strength',
    muscle: 'other',
    sets: [],
    durationMin: null,
    distanceKm: null,
    note: '',
  }
}

describe('个人动作标签', () => {
  it('确认保存时为新自定义动作分配稳定 ID，并把重复动作合并到同一标签', () => {
    let nextId = 0
    const result = tagTrainingExercises(
      [exercise('战绳'), exercise('战绳')],
      [],
      () => `tag-${++nextId}`,
    )
    expect(result.added).toBe(1)
    expect(result.tags).toMatchObject([{ id: 'tag-1', name: '战绳', kind: 'strength', muscle: 'other' }])
    expect(result.exercises.map((item) => item.tagId)).toEqual(['tag-1', 'tag-1'])
  })

  it('按保存后的名称识别动作，旧标签不会覆盖新名字', () => {
    expect(exerciseTagOf(' 跪姿卷腹 ', [customTag])).toEqual(customTag)
    expect(exerciseIdentityOf(exercise(' 辅助引体 ', customTag.id))).toEqual({ key: '辅助引体', name: '辅助引体' })
    const result = tagTrainingExercises([exercise('辅助引体', customTag.id)], [customTag], () => 'tag-assisted')
    expect(result.exercises[0]).toMatchObject({ name: '辅助引体', tagId: 'tag-assisted' })
  })

  it('内置动作的原名不重复加入个人库', () => {
    const result = tagTrainingExercises([exercise('高位下拉')], [], () => 'unused')
    expect(result.added).toBe(0)
    expect(result.tags).toEqual([])
    expect(result.exercises[0]).toMatchObject({ name: '高位下拉' })
    expect(result.exercises[0].tagId).toBeUndefined()
  })

  it('旧训练里还没建标签的自定义动作可直接搜索重用；内置与软删动作不重复列出', () => {
    const training = (id: string, name: string, deletedAt: number | null = null): HealthTraining => ({
      id, code: id, dateKey: `2026-11-0${id}`, time: '', kind: 'strength', title: '',
      exercises: [exercise(name)], durationMin: null, kcalBurned: null, feeling: null, note: '',
      createdAt: 1, updatedAt: 1, deletedAt,
    })
    const legacy = legacyExerciseTagsFromTrainings([
      training('1', '战绳'),
      training('2', '俯卧撑'),
      training('3', '已删除动作', 1),
    ])
    expect(legacy).toHaveLength(1)
    expect(legacy[0]).toMatchObject({ id: 'history:exercise-1', name: '战绳' })
    const saved = tagTrainingExercises([exercise('战绳', legacy[0].id)], [], () => 'tag-rope')
    expect(saved.tags).toMatchObject([{ id: 'tag-rope', name: '战绳' }])
    expect(saved.exercises[0].tagId).toBe('tag-rope')
  })
})
