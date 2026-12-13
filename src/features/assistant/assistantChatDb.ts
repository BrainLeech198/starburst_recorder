import Dexie, { type Table } from 'dexie'
import type { ChatSession } from './assistantChatStore'

interface AssistantChatSnapshot {
  key: 'snapshot'
  currentId: string
  sessions: ChatSession[]
}

class AssistantChatDatabase extends Dexie {
  snapshot!: Table<AssistantChatSnapshot, string>

  constructor() {
    super('starburst-assistant-chat')
    this.version(1).stores({ snapshot: 'key' })
  }
}

const database = new AssistantChatDatabase()

export async function readAssistantChatDatabase() {
  await database.open()
  const snapshot = await database.snapshot.get('snapshot')
  return snapshot ? { sessions: snapshot.sessions, currentId: snapshot.currentId } : null
}

export async function writeAssistantChatDatabase(
  sessions: ChatSession[],
  currentId: string,
) {
  await database.snapshot.put({ key: 'snapshot', sessions, currentId })
}
