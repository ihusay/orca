import { useCallback, useSyncExternalStore } from 'react'

// Chats this device asked for a new title and still waits on.
const regenerating = new Set<string>()
const listeners = new Set<() => void>()

/** False when this chat's title is already being regenerated. */
export function beginChatTitleRegeneration(sessionId: string): boolean {
  if (regenerating.has(sessionId)) {
    return false
  }
  regenerating.add(sessionId)
  listeners.forEach((listener) => listener())
  return true
}

export function endChatTitleRegeneration(sessionId: string): void {
  if (regenerating.delete(sessionId)) {
    listeners.forEach((listener) => listener())
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether this device is waiting for the chat's new title; false for null, which is no chat. */
export function useChatTitleRegenerating(sessionId: string | null): boolean {
  const read = useCallback(() => sessionId !== null && regenerating.has(sessionId), [sessionId])
  return useSyncExternalStore(subscribe, read, read)
}
