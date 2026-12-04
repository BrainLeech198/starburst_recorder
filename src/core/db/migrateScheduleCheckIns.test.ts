import { describe, expect, it } from 'vitest'
import { migrateScheduleCheckIns } from './migrateScheduleCheckIns'

describe('日程打卡照片迁移', () => {
  it('把旧单张照片迁移到 photos，并跳过损坏的数组项', () => {
    const image = { id: 'photo-1', dataUrl: 'data:image/jpeg;base64,AA', width: 8, height: 6 }
    const current = { dateKey: '2026-12-04', photos: [image] }

    expect(
      migrateScheduleCheckIns([
        null,
        'invalid',
        { dateKey: '2026-12-03', photo: image },
        current,
      ]),
    ).toEqual([
      { dateKey: '2026-12-03', photo: image, photos: [image] },
      current,
    ])
  })

  it('returns no check-ins for a non-array value', () => {
    expect(migrateScheduleCheckIns(null)).toEqual([])
  })
})
