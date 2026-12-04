import { describe, expect, it } from 'vitest'
import {
  COMMON_EXERCISES,
  EXERCISE_LIBRARY,
  canonicalizeExercises,
  exerciseKeyOf,
  findExercise,
  resolveExercise,
  searchExercises,
} from './exerciseLibrary'

describe('动作库搜索', () => {
  it('中文名能搜到', () => {
    expect(searchExercises('卧推').map((item) => item.name)).toContain('卧推')
    expect(searchExercises('深蹲')[0].name).toBe('深蹲')
  })

  it('英文别名也能搜到', () => {
    expect(searchExercises('bench').map((item) => item.name)).toContain('卧推')
    expect(searchExercises('squat').map((item) => item.name)).toContain('深蹲')
    expect(searchExercises('plank').map((item) => item.name)).toContain('平板支撑')
  })

  it('同一个动作只出现一次', () => {
    const names = searchExercises('press').map((item) => item.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('空关键词返回默认列表，且不超过上限', () => {
    expect(searchExercises('', 5)).toHaveLength(5)
    expect(searchExercises('', 100)).toHaveLength(EXERCISE_LIBRARY.length)
  })

  it('常用动作都能在库里找到', () => {
    expect(COMMON_EXERCISES).toHaveLength(8)
    expect(COMMON_EXERCISES.every((item) => item !== undefined)).toBe(true)
  })

  it('按名字或别名能补全类型与部位', () => {
    expect(findExercise('硬拉')).toMatchObject({ kind: 'strength', muscle: 'back' })
    expect(findExercise('running')).toMatchObject({ name: '跑步', kind: 'cardio' })
    expect(findExercise('不存在的动作')).toBeUndefined()
  })
})

describe('动作名归一', () => {
  it('精确命中标准名与别名，大小写不敏感', () => {
    expect(resolveExercise('卧推').name).toBe('卧推')
    expect(resolveExercise('BENCH').name).toBe('卧推')
    expect(resolveExercise('下拉').name).toBe('高位下拉')
  })

  it('别名带修饰词也能归到同一动作', () => {
    expect(resolveExercise('下拉练背').name).toBe('高位下拉')
    expect(resolveExercise('练背下拉').name).toBe('高位下拉')
    expect(resolveExercise('高位下拉 ').name).toBe('高位下拉')
    expect(resolveExercise('lat pulldown').name).toBe('高位下拉')
  })

  it('全角与尾部括号补充先清洗再匹配', () => {
    expect(resolveExercise('卧推（杠铃）').name).toBe('卧推')
    expect(resolveExercise('卧推 (40kg)').name).toBe('卧推')
  })

  it('最长命中优先，上斜卧推不被卧推吞掉', () => {
    expect(resolveExercise('上斜卧推').name).toBe('上斜卧推')
    expect(resolveExercise('史密斯上斜卧推').name).toBe('上斜卧推')
    expect(resolveExercise('杠铃卧推').name).toBe('卧推')
  })

  it('危险的短词不配 match，深蹲跳仍是自定义动作', () => {
    expect(resolveExercise('深蹲跳').matched).toBe(false)
    expect(resolveExercise('深蹲跳').key).toBe('custom:深蹲跳')
    expect(resolveExercise('深蹲').name).toBe('深蹲')
  })

  it('库外动作保留原文，键用清洗名', () => {
    const custom = resolveExercise('  战绳  ')
    expect(custom.matched).toBe(false)
    expect(custom.name).toBe('战绳')
    expect(custom.key).toBe('custom:战绳')
  })

  it('同一动作的不同写法落到同一个键', () => {
    expect(exerciseKeyOf('下拉练背')).toBe(exerciseKeyOf('高位下拉'))
    expect(exerciseKeyOf('pulldown')).toBe(exerciseKeyOf('高位下拉'))
    expect(exerciseKeyOf('跑步机')).toBe(exerciseKeyOf('跑步'))
  })

  it('归一只改命中库的动作，校正名字与类型部位', () => {
    const rows = canonicalizeExercises([
      { name: '下拉练背', kind: 'other' as const, muscle: 'other' },
      { name: '战绳', kind: 'strength' as const, muscle: 'arms' },
    ])
    expect(rows[0]).toMatchObject({ name: '高位下拉', kind: 'strength', muscle: 'back' })
    expect(rows[1]).toMatchObject({ name: '战绳', kind: 'strength', muscle: 'arms' })
  })
})
