import type { UnreadTone } from '../../../shared/agent-status/presentation/unread-tone'

export const UNREAD_TITLE_CLASS: Record<UnreadTone, string> = {
  needs: 'text-agent-question-text',
  failed: 'text-destructive',
  done: 'text-unread-text'
}
