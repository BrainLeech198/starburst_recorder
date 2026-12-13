import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>()
  get length() { return this.values.size }
  clear() { this.values.clear() }
  getItem(key: string) { return this.values.get(key) ?? null }
  key(index: number) { return [...this.values.keys()][index] ?? null }
  removeItem(key: string) { this.values.delete(key) }
  setItem(key: string, value: string) { this.values.set(key, String(value)) }
}

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

beforeEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase('starburst-assistant-chat')
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Assistant chat database is still open'))
  })
  const messages = Array.from({ length: 75 }, (_, index) => ({
    id: `legacy-${index}`,
    role: index % 2 === 0 ? 'user' : 'assistant',
    content: `旧对话第 ${index + 1} 条`,
    at: index + 1,
  }))
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(), configurable: true, writable: true,
  })
  localStorage.setItem('sb_assistant_sessions_v1', JSON.stringify({
    current: 'legacy-session',
    sessions: [{
      id: 'legacy-session', title: '长对话', messages,
      createdAt: 1, updatedAt: 75,
    }],
  }))
  vi.resetModules()
})

afterEach(() => {
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
  else Reflect.deleteProperty(globalThis, 'localStorage')
})

describe('助手会话 IndexedDB 迁移', () => {
  it('先完整迁移超过 60 条的旧消息，再清除 localStorage 副本', async () => {
    const store = await import('./assistantChatStore')
    const database = await import('./assistantChatDb')

    await store.initializeAssistantChatStore()

    expect(store.getChatMessages()).toHaveLength(75)
    expect((await database.readAssistantChatDatabase())?.sessions[0]?.messages).toHaveLength(75)
    expect(localStorage.getItem('sb_assistant_sessions_v1')).toBeNull()
  })
})
