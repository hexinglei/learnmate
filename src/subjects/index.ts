import { englishPack } from './english'
import { aiEvalPack } from './ai-eval'
import type { SubjectPack } from './types'

export const SUBJECTS: SubjectPack[] = [englishPack, aiEvalPack]

export function getSubject(id: string): SubjectPack | undefined {
  return SUBJECTS.find((s) => s.id === id)
}

export * from './types'
export { englishPack, aiEvalPack }
