import { useCallback, useEffect, useSyncExternalStore, type RefObject } from 'react'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import {
  getDictationComposerElement,
  subscribeDictationComposerTargets
} from '@/store/slices/dictation/dictation-composer-registry'
import { appendDictationText } from '#shared/speech/dictation/dictation-transcript-spacing'
import type { DictationKeptRecording } from './dictation-kept-recording'
import { isElementVisible } from './dictation-pill-anchor'

/** Shows the words that haven't landed yet in the composer they are going to; call it whenever either changes. */
export function useDictationComposerPreview(
  keptRef: RefObject<DictationKeptRecording | null>
): () => void {
  const refresh = useCallback(() => {
    const kept = keptRef.current
    const target = kept?.target
    const scopeKey = target?.kind === 'composer' && !target.discarded ? target.scopeKey : undefined
    const tentative = useAppStore.getState().liveText.tentative.trim()
    const text = appendDictationText(kept?.deliver.held() ?? '', tentative)
    // Once shown, it stays through the gaps between phrases, so the pill doesn't swap its content each time.
    const showing = text !== '' || useAppStore.getState().dictationPreview !== null
    appStoreActions.setDictationPreview(scopeKey && showing ? { scopeKey, text } : null)
  }, [keptRef])
  // The draft can move to another composer, or be discarded, mid-dictation.
  useEffect(() => subscribeDictationComposerTargets(refresh), [refresh])
  return refresh
}

/** Whether the composer on screen already shows the words, so the pill needn't repeat them. */
export function useDictationShownInComposer(): boolean {
  const scopeKey = useAppStoreKey('dictationPreview', (preview) => preview?.scopeKey)
  return useSyncExternalStore(subscribeDictationComposerTargets, () => {
    const element = scopeKey ? getDictationComposerElement(scopeKey) : null
    return element !== null && isElementVisible(element)
  })
}
