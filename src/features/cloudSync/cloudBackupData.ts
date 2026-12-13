import { splitPrefs } from '@/features/settings/userPrefs'
import type { PrefSnapshot } from '@/features/settings/userPrefs'
import type { BackupData } from '@/core/db/store'
import type { ChatSession } from '@/features/assistant/assistantChatStore'
import type { BackupPayload } from '@/features/diary/diaryBackup'

export interface CloudBackupDataSource {
  exportDatabase: () => Promise<BackupData>
  exportPreferences: () => PrefSnapshot
  exportAssistantSessions: () => ChatSession[] | Promise<ChatSession[]>
}

/** Assemble the exact full-account backup shape used by manual ZIP export. */
export function createCloudBackupPayload(
  database: BackupData,
  preferences: PrefSnapshot,
  assistantSessions: ChatSession[],
): BackupPayload {
  return {
    ...database,
    chats: assistantSessions,
    ...splitPrefs(preferences),
  }
}

/** Read a fresh local snapshot. No network access or local mutation occurs here. */
export async function collectCloudBackupPayload(source: CloudBackupDataSource): Promise<BackupPayload> {
  const [database, preferences, assistantSessions] = await Promise.all([
    source.exportDatabase(),
    Promise.resolve(source.exportPreferences()),
    Promise.resolve(source.exportAssistantSessions()),
  ])
  return createCloudBackupPayload(database, preferences, assistantSessions)
}

/** Production adapter uses the same data sources as the existing DataPage export flow. */
export async function exportCloudBackupPayload(): Promise<BackupPayload> {
  const [diaryRepo, userPrefs, assistantStore] = await Promise.all([
    import('@/features/diary/diaryRepo'),
    import('@/features/settings/userPrefs'),
    import('@/features/assistant/assistantChatStore'),
  ])
  return collectCloudBackupPayload({
    exportDatabase: diaryRepo.exportAllData,
    exportPreferences: userPrefs.exportPrefs,
    exportAssistantSessions: async () => {
      await assistantStore.flushAssistantChatWrites({ allowStorageFailure: true })
      return assistantStore.exportChatSessions()
    },
  })
}
