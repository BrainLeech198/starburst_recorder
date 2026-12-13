import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { readAssistantChatDatabase } from './assistantChatDb'
import type { ChatMessageRecord } from './assistantChatStore'
import {
  flushAssistantChatWrites,
  initializeAssistantChatStore,
  assistantContextMessages,
  assistantTranscriptMessages,
  clearAllChatSessions,
  getChatMessages,
  getCurrentSessionId,
  getChatSessions,
  importChatSessions,
  newChatSession,
  normalizeChatSessions,
  patchChatMessage,
  resolvedActionNotes,
  switchChatSession,
  updateChat,
} from './assistantChatStore'

function message(patch: Partial<ChatMessageRecord> = {}): ChatMessageRecord {
  return {
    id: 'm1',
    role: 'assistant',
    content: '',
    at: 1,
    ...patch,
  }
}

const MEMORY = {
  action: { kind: 'memory' as const, text: '不吃香菜', memoryKind: 'preference' as const },
}

describe('助手卡片的处理结果', () => {
  it('空正文的动作卡片仍进状态上下文，但不伪造一条聊天正文', () => {
    const canceled = message({
      id: 'action-only',
      actions: [{ ...MEMORY, status: 'canceled' }],
    })
    const emptyPlaceholder = message({ id: 'placeholder', content: '' })
    const context = assistantContextMessages([canceled, emptyPlaceholder])

    expect(context).toEqual([canceled])
    expect(assistantTranscriptMessages(context)).toEqual([])
    expect(resolvedActionNotes(context)).toEqual(['用户拒绝，没有写入：记住「不吃香菜」'])
  })

  it('拒绝、撤销和失败都要交给模型', () => {
    const notes = resolvedActionNotes([
      message({
        id: 'a',
        actions: [{ ...MEMORY, status: 'canceled' }],
      }),
      message({
        id: 'b',
        actions: [{ ...MEMORY, status: 'undone' }],
      }),
      message({
        id: 'c',
        actions: [{ ...MEMORY, status: 'failed', error: '网络断开' }],
      }),
    ])
    expect(notes).toHaveLength(3)
    expect(notes[0]).toContain('用户拒绝')
    expect(notes[1]).toContain('撤销')
    expect(notes[2]).toContain('网络断开')
  })

  it('已确认、待确认和空卡片不重复出现', () => {
    const notes = resolvedActionNotes([
      message({
        id: 'a',
        actions: [
          { ...MEMORY, status: 'done' },
          { ...MEMORY, status: 'pending' },
        ],
      }),
      message({ id: 'b' }),
    ])
    expect(notes).toEqual([])
  })
})

describe('全部清空助手对话', () => {
  it('清空旧会话并保留一段空白会话供界面使用', () => {
    updateChat(() => [{ id: 'before-clear', role: 'user', content: 'private', at: 1 }])
    clearAllChatSessions()
    const sessions = getChatSessions()
    expect(sessions).toHaveLength(1)
    expect(sessions[0].messages).toEqual([])
  })
})

describe('后台生成时按原会话保存', () => {
  it('切到新会话后仍能更新旧会话的回答', () => {
    clearAllChatSessions()
    const firstSession = getCurrentSessionId()
    updateChat([message({ id: 'background-reply', content: '' })], firstSession)

    const secondSession = newChatSession()
    updateChat([message({ id: 'new-chat', role: 'user', content: '新问题' })], secondSession)
    switchChatSession(secondSession)

    patchChatMessage('background-reply', { content: '旧会话的回答' }, true, firstSession)

    expect(getChatMessages(firstSession)[0].content).toBe('旧会话的回答')
    expect(getChatMessages(secondSession)[0].content).toBe('新问题')
  })
})

describe('备份里的对话校验', () => {
  it('保留刷新后可撤销的指定日期打卡卡片', () => {
    const checkIn = {
      action: { kind: 'scheduleCheckIn' as const, id: 's1', code: 'r000001', title: '散步', dateKey: '2026-10-25', recordedAt: 1792978200000, expectedUpdatedAt: 1 },
      status: 'done' as const,
      recordId: 's1',
      previous: { checkIn: null, applied: { dateKey: '2026-10-25', recordedAt: 1792978200000 }, done: false, doneAt: null },
    }
    const sessions = normalizeChatSessions(JSON.parse(JSON.stringify([{
      id: 'session', title: '补打卡', createdAt: 1, updatedAt: 2,
      messages: [message({ actions: [checkIn] })],
    }])))
    expect(sessions[0]?.messages[0]?.actions).toEqual([checkIn])
  })

  it('读到中断生成的版本时恢复旧问题、回答和后续消息', () => {
    const sessions = normalizeChatSessions([{
      id: 'interrupted', title: '旧问题', createdAt: 1, updatedAt: 2,
      messages: [
        { id: 'u0', role: 'user', content: '新问题', at: 1 },
        {
          id: 'a0', role: 'assistant', content: '', at: 2, variantIndex: 0,
          variants: [{
            content: '旧回答', at: 2, prompt: { content: '旧问题' },
            continuation: [
              { id: 'u1', role: 'user', content: '后续问题', at: 3 },
              { id: 'a1', role: 'assistant', content: '后续回答', at: 4 },
            ],
          }],
        },
      ],
    }])

    expect(sessions[0].messages.map((item) => item.content)).toEqual([
      '旧问题', '旧回答', '后续问题', '后续回答',
    ])
    expect(sessions[0].messages[1].variants?.[0].continuation).toBeUndefined()
  })

  it('空会话不占备份，正常会话保留', () => {
    const sessions = normalizeChatSessions([
      { id: 'empty', title: '', createdAt: 1, updatedAt: 1, messages: [] },
      {
        id: 'used',
        title: '午饭',
        createdAt: 1,
        updatedAt: 2,
        messages: [{ id: 'm1', role: 'user', content: '记一下午饭', at: 1 }],
      },
    ])
    expect(sessions).toHaveLength(1)
    expect(sessions[0].id).toBe('used')
  })

  it('读回会话时保留卡片的修改前后预览', () => {
    const sessions = normalizeChatSessions([{
      id: 'preview', title: '改收支', createdAt: 1, updatedAt: 1,
      messages: [{
        id: 'm1', role: 'assistant', content: '', at: 1,
        actions: [{
          action: MEMORY.action,
          status: 'pending',
          changes: [{ field: 'assistant.edit.content', before: '原内容', after: '新内容' }],
        }],
      }],
    }])

    expect(sessions[0].messages[0].actions?.[0].changes).toEqual([
      { field: 'assistant.edit.content', before: '原内容', after: '新内容' },
    ])
  })

  it('融合按 id 取较新的一份，替换整组换掉', () => {
    updateChat(() => [{ id: 'local', role: 'user', content: '本机', at: 1 }])
    const other = (updatedAt: number, title: string) => ({
      id: 'other',
      title,
      createdAt: 1,
      updatedAt,
      messages: [{ id: 'm-other', role: 'user' as const, content: title, at: 1 }],
    })

    expect(importChatSessions([other(2, '备份')], 'merge')).toEqual({ added: 1, updated: 0, skipped: 0 })
    expect(importChatSessions([other(1, '旧备份')], 'merge')).toEqual({ added: 0, updated: 0, skipped: 1 })
    expect(importChatSessions([other(3, '新备份')], 'merge')).toEqual({ added: 0, updated: 1, skipped: 0 })
    expect(getChatSessions().find((item) => item.id === 'other')?.title).toBe('新备份')

    expect(importChatSessions([other(4, '只剩这段')], 'replace')).toEqual({ added: 1, updated: 0, skipped: 0 })
    expect(getChatSessions()).toHaveLength(1)
    expect(getChatSessions()[0].title).toBe('只剩这段')
  })

  it('空备份在替换模式下会清除旧会话并留下可用空会话', () => {
    updateChat(() => [{ id: 'before-empty-restore', role: 'user', content: '本机旧内容', at: 1 }])

    expect(importChatSessions([], 'replace')).toEqual({ added: 0, updated: 0, skipped: 0 })
    expect(getChatSessions()).toHaveLength(1)
    expect(getChatSessions()[0].messages).toEqual([])
    expect(getChatSessions().some((session) => session.id === 'before-empty-restore')).toBe(false)
  })

  it('本机新建、备份读入和融合导入都不再按会话数量截断', () => {
    clearAllChatSessions()
    const makeSessions = (prefix: string) =>
      Array.from({ length: 70 }, (_, index) => ({
        id: `${prefix}-${index}`,
        title: `会话 ${index}`,
        createdAt: index + 1,
        updatedAt: index + 1,
        messages: [
          {
            id: `message-${prefix}-${index}`,
            role: 'user' as const,
            content: `消息 ${index}`,
            at: index + 1,
          },
        ],
      }))

    const restored = normalizeChatSessions(makeSessions('restore'))
    expect(restored).toHaveLength(70)
    expect(importChatSessions(restored, 'replace').added).toBe(70)
    expect(getChatSessions()).toHaveLength(70)

    expect(importChatSessions(makeSessions('merge'), 'merge').added).toBe(70)
    expect(getChatSessions()).toHaveLength(140)

    newChatSession()
    expect(getChatSessions()).toHaveLength(141)
    clearAllChatSessions()
  })

  it('单段对话超过 60 条后仍完整持久化到 IndexedDB', async () => {
    await initializeAssistantChatStore()
    clearAllChatSessions()
    const messages = Array.from({ length: 75 }, (_, index) => ({
      id: `long-${index}`,
      role: index % 2 === 0 ? 'user' as const : 'assistant' as const,
      content: `第 ${index + 1} 条`,
      at: index + 1,
    }))

    updateChat(() => messages)
    await flushAssistantChatWrites()

    const stored = await readAssistantChatDatabase()
    expect(stored?.sessions[0]?.messages).toHaveLength(75)
    expect(stored?.sessions[0]?.messages[0]?.id).toBe('long-0')
    expect(stored?.sessions[0]?.messages[74]?.id).toBe('long-74')
    clearAllChatSessions()
    await flushAssistantChatWrites()
  })
})
