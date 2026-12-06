import { describe, expect, it, vi } from 'vitest'
import { emptyPayload } from '@/features/diary/diaryBackup'
import type { BackupData } from '@/core/db/store'
import type { ChatSession } from '@/features/assistant/assistantChatStore'
import { collectCloudBackupPayload, createCloudBackupPayload } from './cloudBackupData'

const database = {
  ...emptyPayload(),
  chats: undefined,
  prefs: undefined,
  aiModels: undefined,
} as unknown as BackupData

const sessions: ChatSession[] = [{
  id: 'session-1',
  title: '保留的会话',
  messages: [],
  createdAt: 1,
  updatedAt: 2,
}]

describe('cloud backup data collection', () => {
  it('combines database, assistant conversations, and split allowlisted preferences', () => {
    const payload = createCloudBackupPayload(database, {
      'starburst.theme': 'paper',
      sb_ai_models: '[{"apiKey":"secret"}]',
      'not-a-backup-key': 'drop',
    }, sessions)

    expect(payload.entries).toEqual([])
    expect(payload.chats).toEqual(sessions)
    expect(payload.prefs).toEqual({ 'starburst.theme': 'paper' })
    expect(payload.aiModels).toEqual({ sb_ai_models: '[{"apiKey":"secret"}]' })
  })

  it('reads all local sources concurrently and returns their snapshot together', async () => {
    const exportDatabase = vi.fn(async () => database)
    const exportPreferences = vi.fn(() => ({ sb_locale: 'zh' }))
    const exportAssistantSessions = vi.fn(() => sessions)

    const payload = await collectCloudBackupPayload({
      exportDatabase,
      exportPreferences,
      exportAssistantSessions,
    })

    expect(payload.chats).toEqual(sessions)
    expect(payload.prefs).toEqual({ sb_locale: 'zh' })
    expect(exportDatabase).toHaveBeenCalledOnce()
    expect(exportPreferences).toHaveBeenCalledOnce()
    expect(exportAssistantSessions).toHaveBeenCalledOnce()
  })
})
