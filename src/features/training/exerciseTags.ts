import type { HealthTraining, TrainingExercise, TrainingExerciseTag } from '@/core/db/schema'
import { EXERCISE_LIBRARY } from './exerciseLibrary'

/** Match a personal action by exact normalized name; broad fuzzy matches can merge distinct movements. */
export function exerciseTagOf(
  name: string,
  tags: TrainingExerciseTag[],
): TrainingExerciseTag | undefined {
  const key = name.trim()
  if (key === '') return undefined
  return tags.find((tag) => tag.name.trim() === key)
}

/** Expose legacy custom movements for reuse before they have been explicitly saved as tags. */
export function legacyExerciseTagsFromTrainings(
  trainings: HealthTraining[],
  exerciseTags: TrainingExerciseTag[] = [],
): TrainingExerciseTag[] {
  const knownNames = new Set(exerciseTags.map((tag) => tag.name.trim()))
  const libraryNames = new Set(EXERCISE_LIBRARY.map((item) => item.name))
  const seen = new Set<string>()
  const result: TrainingExerciseTag[] = []
  const ordered = trainings
    .filter((training) => training.deletedAt === null)
    .slice()
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.time.localeCompare(a.time))
  for (const training of ordered) {
    for (const exercise of training.exercises ?? []) {
      const key = exercise.name.trim()
      if (
        key === '' ||
        knownNames.has(key) ||
        seen.has(key) ||
        libraryNames.has(key)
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

/** Compare the name shown in the saved record. */
export function exerciseIdentityOf(exercise: Pick<TrainingExercise, 'name'>): { key: string; name: string } {
  const name = exercise.name.trim()
  return { key: name, name }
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
    const existing = exerciseTagOf(exercise.name, tags)
    if (existing) return { ...exercise, tagId: existing.id }

    const name = exercise.name.trim()
    if (name === '' || name.length > 80 || tags.length >= 500 || EXERCISE_LIBRARY.some((item) => item.name === name)) {
      const withoutTag = { ...exercise }
      delete withoutTag.tagId
      return withoutTag
    }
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
