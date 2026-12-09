/**
 * 睡眠识别解析的回归用例：模型输出千奇百怪，坏字段必须单独丢弃，
 * 不能牵连整份结果；缺项保持 null，不补 0。
 */
import { describe, expect, it } from 'vitest'
import { buildSleepUserContent, parseSleepReply } from './sleepVision'

describe('buildSleepUserContent', () => {
  it('把同一夜的多张截图和描述一起交给模型', () => {
    expect(buildSleepUserContent('读取这两张图', ['image-a', 'image-b'])).toEqual([
      { type: 'text', text: '读取这两张图' },
      { type: 'image_url', image_url: { url: 'image-a' } },
      { type: 'image_url', image_url: { url: 'image-b' } },
    ])
  })
})

describe('parseSleepReply', () => {
  it('读出完整的一夜', () => {
    const guess = parseSleepReply(
      JSON.stringify({
        date: '2026-12-02',
        bedtime: '23:10',
        wakeTime: '07:07',
        deepMinutes: 119,
        lightMinutes: 300,
        remMinutes: 58,
        wakeCount: 1,
        wakeEvents: [{ time: '03:20', minutes: 5 }],
        quality: 4,
      }),
    )
    expect(guess).toEqual({
      dateKey: '2026-12-02',
      bedtime: '23:10',
      wakeTime: '07:07',
      deepMinutes: 119,
      lightMinutes: 300,
      remMinutes: 58,
      quality: 4,
      wakeCount: 1,
      wakeMinutes: null,
      wakeEvents: [{ time: '03:20', minutes: 5 }],
      stageEvents: [],
    })
  })

  it('把中文和复合时长换算成分钟', () => {
    const guess = parseSleepReply(
      JSON.stringify({
        deepMinutes: '1小时59分',
        lightMinutes: '5 小时',
        remMinutes: '1h20m',
        wakeCount: '1 次',
      }),
    )
    expect(guess).not.toBeNull()
    expect(guess?.deepMinutes).toBe(119)
    expect(guess?.lightMinutes).toBe(300)
    expect(guess?.remMinutes).toBe(80)
    expect(guess?.wakeCount).toBe(1)
  })

  it('剥掉代码块，只读到分期也算成功', () => {
    const guess = parseSleepReply(
      '```json\n{"deepMinutes": 120, "remMinutes": 60}\n```',
    )
    expect(guess).not.toBeNull()
    expect(guess?.deepMinutes).toBe(120)
    expect(guess?.remMinutes).toBe(60)
    expect(guess?.bedtime).toBe('')
    expect(guess?.lightMinutes).toBeNull()
    expect(guess?.stageEvents).toEqual([])
  })

  it('读出图表里的清醒汇总，并从清醒区间补一条夜醒事件', () => {
    const guess = parseSleepReply(
      JSON.stringify({
        bedtime: '00:18',
        wakeTime: '09:30',
        wakeCount: 1,
        wakeMinutes: 68,
        stageEvents: [
          { start: '00:18', end: '02:00', stage: 'light', estimated: true },
          { start: '07:46', end: '08:54', stage: 'awake', estimated: true },
          { start: '08:54', end: '09:30', stage: 'rem', estimated: true },
        ],
      }),
    )
    expect(guess?.wakeCount).toBe(1)
    expect(guess?.wakeMinutes).toBe(68)
    expect(guess?.wakeEvents).toEqual([{ time: '07:46', minutes: 68, estimated: true }])
    expect(guess?.stageEvents).toHaveLength(3)
    expect(guess?.stageEvents[1]).toMatchObject({ stage: 'awake', estimated: true })
  })

  it('兼容 deep / light / rem 简写和中文时刻', () => {
    const guess = parseSleepReply(
      JSON.stringify({ bedtime: '23点10分', wakeTime: '7点05分', deep: 90, light: 200 }),
    )
    expect(guess?.bedtime).toBe('23:10')
    expect(guess?.wakeTime).toBe('07:05')
    expect(guess?.deepMinutes).toBe(90)
    expect(guess?.lightMinutes).toBe(200)
  })

  it('坏字段单独丢弃，不影响其它字段', () => {
    const guess = parseSleepReply(
      JSON.stringify({
        bedtime: '25:90',
        wakeTime: '07:00',
        deepMinutes: 5000,
        lightMinutes: -3,
        quality: 9,
        wakeCount: '很多',
        wakeEvents: [
          { time: '03:00', minutes: 5 },
          { time: '坏时刻', minutes: 5 },
          { time: '04:00', minutes: -1 },
          '不是对象',
        ],
      }),
    )
    expect(guess?.bedtime).toBe('')
    expect(guess?.wakeTime).toBe('07:00')
    expect(guess?.deepMinutes).toBeNull()
    expect(guess?.lightMinutes).toBeNull()
    expect(guess?.quality).toBeNull()
    // 有效逐条夜醒事件可补出次数，即使模型给的汇总次数坏了。
    expect(guess?.wakeCount).toBe(1)
    expect(guess?.wakeEvents).toEqual([{ time: '03:00', minutes: 5 }])
    expect(guess?.wakeMinutes).toBeNull()
    expect(guess?.stageEvents).toEqual([])
  })

  it('认不出任何睡眠信息时返回 null', () => {
    expect(parseSleepReply('没有 JSON')).toBeNull()
    expect(parseSleepReply('{"note":"昨晚睡得不错"}')).toBeNull()
    expect(parseSleepReply('{坏掉的 JSON')).toBeNull()
  })
})
