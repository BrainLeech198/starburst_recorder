import type { HealthTraining, TrainingExercise, TrainingExerciseTag } from '@/core/db/schema'
import { cleanExerciseName, resolveExercise } from './exerciseLibrary'

/** Match a personal action by exact normalized name; broad fuzzy matches can merge distinct movements. */
export function exerciseTagOf(
  name: string,
  tags: TrainingExerciseTag[],
): TrainingExerciseTag | undefined {
  const key = cleanExerciseName(name)
  if (key === '') return undefined
  return tags.find((tag) => cleanExerciseName(tag.name) === key)
}

/** Expose legacy custom movements for reuse before they have been explicitly saved as tags. */
export function legacyExerciseTagsFromTrainings(
  trainings: HealthTraining[],
  exerciseTags: TrainingExerciseTag[] = [],
): TrainingExerciseTag[] {
  const knownNames = new Set(exerciseTags.map((tag) => cleanExerciseName(tag.name)))
  const knownIds = new Set(exerciseTags.map((tag) => tag.id))
  const seen = new Set<string>()
  const result: TrainingExerciseTag[] = []
  const ordered = trainings
    .filter((training) => training.deletedAt === null)
    .slice()
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.time.localeCompare(a.time))
  for (const training of ordered) {
    for (const exercise of training.exercises ?? []) {
      const key = cleanExerciseName(exercise.name)
      if (
        key === '' ||
        knownNames.has(key) ||
        (exercise.tagId !== undefined && knownIds.has(exercise.tagId)) ||
        seen.has(key) ||
        resolveExercise(exercise.name).matched
      ) continue
      result.push({
        id: `history:${exercise.id}`,
        name: exercise.name.trim(),
        kind: exercise.kind,
        muscle: exercise.muscle,
      })
      seen.add(key)
      if (result.length >= 100) return result
    }
  }
  return result
}

/** Identity used by progress, last-session copy, and comparison; legacy records fall back to their name. */
export function exerciseIdentityOf(
  exercise: Pick<TrainingExercise, 'name' | 'tagId'>,
  tags: TrainingExerciseTag[] = [],
): { key: string; name: string } {
  const byId = exercise.tagId ? tags.find((tag) => tag.id === exercise.tagId) : undefined
  const tag = byId ?? exerciseTagOf(exercise.name, tags)
  if (tag) return { key: `tag:${tag.id}`, name: tag.name }
  const resolved = resolveExercise(exercise.name)
  return { key: resolved.key, name: resolved.name }
}

/** Attach existing tag IDs and create new tags only for confirmed, non-library actions. */
export function tagTrainingExercises(
  exercises: TrainingExercise[],
  currentTags: TrainingExerciseTag[],
  createId: () => string,
): { exercises: TrainingExercise[]; tags: TrainingExerciseTag[]; added: number } {
  const tags = currentTags.slice()
  let added = 0
  const tagged = exercises.map((exercise) => {
    const byId = exercise.tagId ? tags.find((tag) => tag.id === exercise.tagId) : undefined
    const existing = byId ?? exerciseTagOf(exercise.name, tags)
    if (existing) return { ...exercise, name: existing.name, tagId: existing.id }

    const resolved = resolveExercise(exercise.name)
    if (resolved.matched) {
      const withoutTag = { ...exercise }
      delete withoutTag.tagId
      return { ...withoutTag, name: resolved.name, kind: resolved.kind, muscle: resolved.muscle }
    }

    const name = exercise.name.trim().slice(0, 80)
    if (name === '' || tags.length >= 500) return exercise
    const tag: TrainingExerciseTag = {
      id: createId(),
      name,
      kind: exercise.kind,
      muscle: exercise.muscle,
    }
    tags.push(tag)
    added += 1
    return { ...exercise, name, tagId: tag.id }
  })
  return { exercises: tagged, tags, added }
}
