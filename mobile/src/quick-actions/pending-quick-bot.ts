import type { QuickBotTarget } from './quick-bot-link'

export type PendingQuickBot = { id: number; target: QuickBotTarget }

// Held outside React: a link or a native tap publishes it and QuickBotRouter opens it.
let pending: PendingQuickBot | null = null
let nextId = 0
const listeners = new Set<() => void>()

function set(next: PendingQuickBot | null): void {
  pending = next
  listeners.forEach((listener) => listener())
}

export function publishQuickBot(target: QuickBotTarget): void {
  nextId += 1
  set({ id: nextId, target })
}

export function clearQuickBot(id: number): void {
  if (pending?.id === id) {
    set(null)
  }
}

export function subscribeToPendingQuickBot(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const readPendingQuickBot = (): PendingQuickBot | null => pending
