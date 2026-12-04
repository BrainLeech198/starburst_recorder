import type { ScheduleCheckIn } from './schema'

/**
 * Upgrade legacy schedule check-ins from one `photo` to `photos`.
 * Invalid array items are dropped so one malformed check-in cannot abort the
 * IndexedDB database upgrade and make every table appear unavailable.
 */
export function migrateScheduleCheckIns(raw: unknown): ScheduleCheckIn[] {
  if (!Array.isArray(raw)) return []

  return raw.flatMap((value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return []

    const checkIn = value as Record<string, unknown>
    if (Array.isArray(checkIn.photos)) return [checkIn as unknown as ScheduleCheckIn]

    return [
      {
        ...checkIn,
        photos: checkIn.photo ? [checkIn.photo] : [],
      } as unknown as ScheduleCheckIn,
    ]
  })
}
