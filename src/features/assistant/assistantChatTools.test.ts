import { describe, expect, it } from 'vitest'
import type { ChatMessageRecord } from './assistantChatStore'
import {
  appendChatVariant,
  beginChatRegeneration,
  deleteChatFrom,
  deleteChatMessages,
  editChatPrompt,
  getChatMessages,
  getChatSessions,
  getCurrentSessionId,
  switchChatVariant,
  updateChat,
} from './assistantChatStore'

function message(patch: Partial<ChatMessageRecord>): ChatMessageRecord {
  return { id: 'm1', role: 'user', content: '', at: 1, ...patch }
}

function reset(messages: ChatMessageRecord[]) {
  updateChat(() => messages)
}

describe('回答版本', () => {
  it('重新生成把旧回答留成第一版，可以左右切回', () => {
    reset([message({ id: 'a', role: 'assistant', content: '第一版' })])

    beginChatRegeneration('a')
    expect(getChatMessages()[0].content).toBe('')

    appendChatVariant('a', { content: '第二版', at: 2 })
    const updated = getChatMessages()[0]
    expect(updated.content).toBe('第二版')
    expect(updated.variants?.map((item) => item.content)).toEqual(['第一版', '第二版'])
    expect(updated.variantIndex).toBe(1)

    switchChatVariant('a', -1)
    expect(getChatMessages()[0].content).toBe('第一版')
    switchChatVariant('a', 1)
    expect(getChatMessages()[0].content).toBe('第二版')
  })
})

describe('分支与删除', () => {
  it('编辑旧问题不新建会话，切换版本会恢复对应的问题和后续对话', () => {
    reset([
      message({ id: 'u0', content: '原始问题' }),
      message({ id: 'a0', role: 'assistant', content: '旧回答' }),
      message({ id: 'u1', content: '后续问题' }),
      message({ id: 'a1', role: 'assistant', content: '后续回答' }),
    ])
    const sourceId = getCurrentSessionId()
    const sourceCount = getChatSessions().length

    expect(editChatPrompt('u0', '修改后的问题')).toBe('a0')
    expect(getCurrentSessionId()).toBe(sourceId)
    expect(getChatSessions()).toHaveLength(sourceCount)
    expect(getChatMessages().map((item) => item.id)).toEqual(['u0', 'a0'])
    expect(getChatMessages()[0].content).toBe('修改后的问题')
    expect(getChatMessages()[1].variants?.[0]).toMatchObject({
      content: '旧回答',
      prompt: { content: '原始问题' },
      continuation: [
        { id: 'u1', content: '后续问题' },
        { id: 'a1', content: '后续回答' },
      ],
    })

    appendChatVariant('a0', { content: '新回答', at: 3 })
    switchChatVariant('a0', -1)
    expect(getChatMessages().map((item) => item.content)).toEqual([
      '原始问题', '旧回答', '后续问题', '后续回答',
    ])

    switchChatVariant('a0', 1)
    updateChat((current) => [...current, message({ id: 'u2', content: '新路径的后续问题' })])
    switchChatVariant('a0', -1)
    expect(getChatMessages().map((item) => item.id)).toEqual(['u0', 'a0', 'u1', 'a1'])
    switchChatVariant('a0', 1)
    expect(getChatMessages().map((item) => item.id)).toEqual(['u0', 'a0', 'u2'])
  })

  it('删除后续消息后，回答版本里相同的隐藏副本不会再出现', () => {
    const continuation = [
      message({ id: 'u1', content: '后续问题' }),
      message({ id: 'a1', role: 'assistant', content: '后续回答' }),
    ]
    reset([
      message({ id: 'u0', content: '原始问题' }),
      message({
        id: 'a0',
        role: 'assistant',
        content: '第一版',
        variants: [
          { content: '第一版', prompt: { content: '原始问题' }, continuation, at: 2 },
          { content: '第二版', prompt: { content: '原始问题' }, continuation, at: 3 },
        ],
        variantIndex: 0,
      }),
      ...continuation,
    ])

    expect(deleteChatFrom('u1')).toBe(2)
    switchChatVariant('a0', 1)
    expect(getChatMessages().map((item) => item.id)).toEqual(['u0', 'a0'])
    switchChatVariant('a0', -1)
    expect(getChatMessages().map((item) => item.id)).toEqual(['u0', 'a0'])
  })
})

describe('消息删除', () => {
  it('删除这条及之后只留前面的消息', () => {
    reset([
      message({ id: 'a', content: '一' }),
      message({ id: 'b', content: '二' }),
      message({ id: 'c', content: '三' }),
    ])
    expect(deleteChatFrom('b')).toBe(2)
    expect(getChatMessages().map((item) => item.content)).toEqual(['一'])
  })

  it('多选删除只删点中的消息', () => {
    reset([
      message({ id: 'a', content: '一' }),
      message({ id: 'b', content: '二' }),
      message({ id: 'c', content: '三' }),
    ])
    deleteChatMessages(['a', 'c'])
    expect(getChatMessages().map((item) => item.content)).toEqual(['二'])
  })
})
