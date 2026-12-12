import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { afterEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { dexieStore } from './dexieStore'
import type { HealthFood } from './schema'
import type { BackupData, BackupSections } from './store'

const require = createRequire(import.meta.url)
const { createDatabase } = require('../../../electron/database.cjs') as {
  createDatabase: (file: string) => {
    call: (method: string, args: unknown[]) => unknown
    close: () => void
  }
}

const timestamps = { createdAt: 100, updatedAt: 100, deletedAt: null }
const macros = { kcal: 116, protein: 2.6, carbs: 25.9, fat: 0.3 }
const source: HealthFood = {
  ...timestamps, ...macros, id: 'source', code: 'F000001', name: '米饭', tags: [],
  servingName: null, servingGrams: null, photo: null,
}
const target: HealthFood = { ...source, id: 'target', code: 'F000002', name: '糙米', kcal: 130 }

function healthSections(trashedId: string): BackupSections {
  return {
    health: {
      profile: null,
      foods: [source, target].map((food) => ({ ...food, deletedAt: food.id === trashedId ? 200 : null })),
      meals: [{ ...timestamps, id: 'meal', name: '套餐', photo: null, items: [{ foodId: source.id, grams: 100 }] }],
      intakes: [{
        ...timestamps, ...macros, id: 'intake', code: 'D000001', dateKey: '2026-11-11', time: '12:00',
        foodId: source.id, name: source.name, grams: 100, source: 'library',
      }],
      sleeps: [],
    },
  }
}

describe.each(['SQLite', 'Dexie'])('%s 食物合并', (backend) => {
  afterEach(async () => {
    if (backend === 'Dexie') await db.delete()
  })

  it.each(['source', 'target'])('拒绝回收站中的 %s，不更改食物、套餐或摄入', async (trashedId) => {
    const sqlite = backend === 'SQLite' ? createDatabase(':memory:') : null
    try {
      if (!sqlite) await db.open()
      const store = sqlite ? {
        replaceSections: (sections: BackupSections) => sqlite.call('replaceSections', [sections]),
        exportAllData: () => sqlite.call('exportAllData', []) as BackupData,
        mergeHealthFoods: async (sourceId: string, targetId: string) => sqlite.call('mergeHealthFoods', [sourceId, targetId]),
      } : dexieStore

      await store.replaceSections(healthSections(trashedId))
      const before = await store.exportAllData()
      expect(before.foods.find((food) => food.id === trashedId)?.deletedAt).toBe(200)
      expect(before.meals[0]?.items[0]?.foodId).toBe(source.id)
      expect(before.intakes[0]?.foodId).toBe(source.id)

      await expect(store.mergeHealthFoods(source.id, target.id)).rejects.toThrow('merge: food not found')

      const after = await store.exportAllData()
      expect(after.foods).toEqual(before.foods)
      expect(after.meals).toEqual(before.meals)
      expect(after.intakes).toEqual(before.intakes)
    } finally {
      sqlite?.close()
    }
  })
})
