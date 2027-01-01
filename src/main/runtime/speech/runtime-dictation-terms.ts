import {
  dictationTermsFor,
  MAX_DICTATION_TERMS,
  normalizeDictationTerms,
  type DictationTerm
} from '#shared/speech/dictation/dictation-dictionary'
import { getRepoIdFromWorktreeId } from '#shared/worktree/id'
import type { RuntimeStore } from '../construction/runtime-store-contract'

/** This host's dictionary for a worktree; a folder workspace has no repo row, so it gets the personal terms. */
export function hostDictationTerms(
  store: RuntimeStore,
  worktreeId: string | undefined
): DictationTerm[] {
  const repo = worktreeId ? store.getRepo(getRepoIdFromWorktreeId(worktreeId)) : undefined
  return dictationTermsFor(store.getSettings().voice, repo)
}

/** `added` after the saved terms; an entry already there stays once. */
export function addPersonalTerms(
  saved: readonly DictationTerm[],
  added: readonly DictationTerm[]
): DictationTerm[] {
  const next = [...saved, ...added]
  const distinct = new Set(next.map((entry) => `${entry.term}\u0000${entry.heardAs ?? ''}`))
  // Normalizing would cut the overflow silently.
  if (distinct.size > MAX_DICTATION_TERMS) {
    throw new Error(`The dictation dictionary holds at most ${MAX_DICTATION_TERMS} terms.`)
  }
  return normalizeDictationTerms(next) ?? []
}

/** Ignores case, so a term can be removed without recalling how it was typed. */
export function removePersonalTerms(
  saved: readonly DictationTerm[],
  removed: readonly string[]
): DictationTerm[] {
  const names = new Set(removed.map((term) => term.toLowerCase()))
  return saved.filter((entry) => !names.has(entry.term.toLowerCase()))
}
