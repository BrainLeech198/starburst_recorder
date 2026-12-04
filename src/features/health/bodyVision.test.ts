/**
 * 身体数据识别解析的回归用例：模型可能带单位、用简写、给越界值，
 * 坏字段单独丢弃；一条有效数据都没有才返回 null。
 */
import { describe, expect, it } from 'vitest'
import { parseBodyReply } from './bodyVision'

describe('parseBodyReply', () => {
  it('读出完整的体重、体脂和围度', () => {
    const guess = parseBodyReply(
      JSON.stringify({
        date: '2026-12-02',
        weightKg: 72.4,
        bodyFatPct: 18.6,
        waistCm: 82,
        abdomenCm: null,
        chestCm: null,
        upperArmCm: 33,
        thighCm: null,
        calfCm: null,
        neckCm: null,
      }),
    )
    expect(guess).toEqual({
      dateKey: '2026-12-02',
      weightKg: 72.4,
      bodyFatPct: 18.6,
      measurements: { waistCm: 82, upperArmCm: 33 },
    })
  })

  it('把带单位的字符串数字抠出来', () => {
    const guess = parseBodyReply(
      JSON.stringify({ weightKg: '72.4kg', bodyFatPct: '18.6%', waistCm: '82 cm' }),
    )
    expect(guess?.weightKg).toBe(72.4)
    expect(guess?.bodyFatPct).toBe(18.6)
    expect(guess?.measurements).toEqual({ waistCm: 82 })
  })

  it('兼容 weight / bodyFat 简写', () => {
    const guess = parseBodyReply(JSON.stringify({ weight: 70, bodyFat: 20 }))
    expect(guess?.weightKg).toBe(70)
    expect(guess?.bodyFatPct).toBe(20)
  })

  it('越界的读数按没读到处理', () => {
    const guess = parseBodyReply(
      JSON.stringify({ weightKg: 500, bodyFatPct: 90, waistCm: 500, upperArmCm: 33 }),
    )
    expect(guess?.weightKg).toBeNull()
    expect(guess?.bodyFatPct).toBeNull()
    expect(guess?.measurements).toEqual({ upperArmCm: 33 })
  })

  it('坏字段单独丢弃，不牵连整份结果', () => {
    const guess = parseBodyReply(
      JSON.stringify({
        date: '2026-02-30',
        weightKg: 72.4,
        bodyFatPct: '没有数字',
        waistCm: -5,
        chestCm: 102,
      }),
    )
    expect(guess?.dateKey).toBe('')
    expect(guess?.weightKg).toBe(72.4)
    expect(guess?.bodyFatPct).toBeNull()
    expect(guess?.measurements).toEqual({ chestCm: 102 })
  })

  it('剥掉代码块，只读到体脂也算成功', () => {
    const guess = parseBodyReply('```json\n{"bodyFatPct": 18.6}\n```')
    expect(guess).not.toBeNull()
    expect(guess?.bodyFatPct).toBe(18.6)
    expect(guess?.weightKg).toBeNull()
    expect(guess?.measurements).toEqual({})
  })

  it('认不出任何身体数据时返回 null', () => {
    expect(parseBodyReply('没有 JSON')).toBeNull()
    expect(parseBodyReply('{"note":"今天状态不错"}')).toBeNull()
    expect(parseBodyReply('{坏掉的 JSON')).toBeNull()
    expect(parseBodyReply(JSON.stringify({ weightKg: 0, waistCm: 0 }))).toBeNull()
  })
})
