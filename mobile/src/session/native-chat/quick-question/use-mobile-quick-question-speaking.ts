import { useCallback, useContext, useLayoutEffect, useRef } from 'react'
import { MobileDictationHostContext } from '../../../dictation/mobile-dictation-host-context'

/** Whether words are being spoken into this card or chat box now, or wait there on a Retry. Reads the moment it is
 *  called, so a card may ask again after something it waited for. */
export function useMobileQuickQuestionSpeaking(): (id: string) => boolean {
  const host = useContext(MobileDictationHostContext)
  const latest = useRef(host)
  useLayoutEffect(() => {
    latest.current = host
  })
  return useCallback((id) => {
    const target = latest.current?.owner?.target
    return target?.field === 'chat' && target.scope === id && latest.current?.getUnderway() === true
  }, [])
}
