import { describe, expect, it } from 'vitest'
import { parseDateKey, parseTranscript, recordInputContent } from './aiVision'

describe('recordInputContent', () => {
  const image = 'data:image/jpeg;base64,AA=='

  it('保留文字模型的原有请求格式', () => {
    expect(recordInputContent({ vision: 'no' }, '午餐花了 25', [], '读取小票')).toBe('午餐花了 25')
  })

  it('只传图片也会发送识别指令，提供文字时将其作为补充', () => {
    expect(recordInputContent({ vision: 'unknown' }, '', [image], '读取小票')).toEqual([
      { type: 'text', text: '读取小票' },
      { type: 'image_url', image_url: { url: image } },
    ])
    expect(recordInputContent({ vision: 'yes' }, '以实付为准', [image], '读取小票')).toEqual([
      { type: 'text', text: '读取小票\n用户补充：以实付为准' },
      { type: 'image_url', image_url: { url: image } },
    ])
  })

  it('已知模型不支持图片时阻止请求', () => {
    expect(() => recordInputContent({ vision: 'no' }, '', [image], '读取小票')).toThrow()
  })
})

describe('parseDateKey', () => {
  it('兼容中文、斜杠、短横线三种写法', () => {
    expect(parseDateKey('2026年10月15日')).toBe('2026-10-15')
    expect(parseDateKey('2026/10/15')).toBe('2026-10-15')
    expect(parseDateKey('2026-10-15')).toBe('2026-10-15')
  })

  it('只有月日时补上今年', () => {
    expect(parseDateKey('10月15日')).toBe(`${new Date().getFullYear()}-10-15`)
  })

  it('不存在的日期和空值都丢掉', () => {
    expect(parseDateKey('2026-02-30')).toBe('')
    expect(parseDateKey('')).toBe('')
    expect(parseDateKey(undefined)).toBe('')
  })
})

describe('parseTranscript', () => {
  it('读出日期、天气和正文，并剥掉代码块', () => {
    const reply =
      '```json\n{"date":"2026年10月15日","weather":"晴天","content":"下午的课很困。\\n\\n晚上有了新点子。"}\n```'
    expect(parseTranscript(reply)).toEqual({
      dateKey: '2026-10-15',
      weather: '晴',
      content: '下午的课很困。\n\n晚上有了新点子。',
    })
  })

  it('日期或天气缺失时留空，正文照常保留', () => {
    const reply = '{"date":"","weather":"","content":"只认出正文。"}'
    expect(parseTranscript(reply)).toEqual({ dateKey: '', weather: '', content: '只认出正文。' })
  })

  it('模型没按 JSON 回时，整段当正文兜底', () => {
    expect(parseTranscript('今天就写了一段话。')).toEqual({
      dateKey: '',
      weather: '',
      content: '今天就写了一段话。',
    })
  })

  it('照片里没字时返回 null', () => {
    expect(parseTranscript('EMPTY')).toBeNull()
    expect(parseTranscript('```\nEMPTY\n```')).toBeNull()
    expect(parseTranscript('')).toBeNull()
  })
})
