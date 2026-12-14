import { useNativeChatAnnotations } from '../../annotations/native-chat-annotations'
import { serializeNativeChatAgentReferences } from '../pickers/native-chat-agent-reference-send'
import {
  readNativeChatReplyTarget,
  nativeChatReplyCustody,
  restoreNativeChatReplyTarget,
  settleNativeChatReplySend
} from '@/store/native-chat/replies/native-chat-reply-target'
import { addressNativeChatReply } from './native-chat-structured-composer-reply'
import type { NativeChatPickerState } from '../pickers/use-native-chat-picker-state'
import {
  hasNativeChatStagedFiles,
  hasRestoredNativeChatDraftPaths,
  captureNativeChatStagedInput,
  forgetRemovedNativeChatStagedFiles
} from '@/store/native-chat/drafts/native-chat-draft-attachment-staging'
import { mayHoldAgentReferences } from '../../../../../../shared/orchestration/mailbox/orchestration-agent-reference'
import {
  promptHasInteractionModeSkill,
  promptSkillRefs
} from '../editor/native-chat-prompt-document'
import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import type { ImeDeferredSubmission } from '../editor/use-deferred-ime-clear'
import { completeNativeChatStructuredUserAction } from './native-chat-structured-user-action'
import { parseAgentSessionInteractionCommand } from '../../../../../../shared/agent-session/options/permissions/agent-session-interaction-mode'
import {
  isStructuredAgentSessionGoalCommand,
  structuredAgentSessionCommandChangesConversation
} from '../../../../../../shared/agent-session/view/structured-agent-session-composer'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import {
  classifyNativeChatStructuredSubmission,
  structuredComposerImageBlock,
  dispatchNativeChatStructuredComposerText,
  nativeChatStructuredSendFailureNotice
} from './native-chat-structured-composer-dispatch'
import type { NativeChatComposerSendIntent } from './native-chat-composer-send-intent'
import type { NativeChatStructuredComposerTransport } from './native-chat-structured-composer-transport'
import type { NativeChatComposerImageAttachment } from '@/store/native-chat/attachments/native-chat-image-attachment'
import { showOrcaAwayNow } from '@/runtime/orca-away/orca-away-status'
import {
  captureNativeChatComposerSubmission,
  subscribeToNativeChatComposerDraftAppend
} from '@/store/native-chat/drafts/native-chat-composer-draft-memory'
import {
  finishNativeChatComposerSubmission,
  readNativeChatComposerDraft,
  updateNativeChatComposerDraft
} from '@/store/native-chat/drafts/native-chat-composer-draft-store'
import { currentDraftScope } from '@/store/native-chat/drafts/native-chat-launch-draft-source'
import { nativeChatComposerDraftLeftAfterSend } from '@/store/native-chat/drafts/native-chat-composer-draft-comparison'
import {
  admitNativeChatPastedText,
  projectNativeChatPastedText
} from '../../paste/native-chat-composer-pasted-text-references'

export type UseNativeChatStructuredComposerSendArgs = {
  agent: AgentType
  draftScopeKey: string
  imageAttachments: readonly NativeChatComposerImageAttachment[]
  structuredTransport?: NativeChatStructuredComposerTransport
  isComposing: () => boolean
  composingSubmissionRef?: RefObject<ImeDeferredSubmission | null>
  /** The picker's reading of the text: a command, the chat's or the agent's, never carries a reply. */
  classifySend: NativeChatPickerState['classifySend']
  clearSkillOrigin: () => void
  setDraft: (value: string) => void
  setCaret: (caret: number) => void
}

export type NativeChatStructuredComposerSend = (
  text: string,
  attachments?: readonly NativeChatComposerImageAttachment[],
  intent?: NativeChatComposerSendIntent
) => Promise<boolean>

/** Hand off cited text at send time and ordinary drafts on transport admission. */
export function useNativeChatStructuredComposerSend({
  agent,
  draftScopeKey,
  imageAttachments,
  structuredTransport,
  isComposing,
  composingSubmissionRef,
  classifySend,
  clearSkillOrigin,
  setDraft,
  setCaret
}: UseNativeChatStructuredComposerSendArgs): NativeChatStructuredComposerSend {
  const annotations = useNativeChatAnnotations(draftScopeKey)
  const pendingModeScopeRef = useRef<string | null>(null)
  const shownScopeRef = useRef(draftScopeKey)
  useLayoutEffect(() => {
    shownScopeRef.current = draftScopeKey
  }, [draftScopeKey])
  return useCallback<NativeChatStructuredComposerSend>(
    // oxlint-disable-next-line complexity -- unchanged size; one send, read top to bottom
    async (text, attachments = imageAttachments, intent): Promise<boolean> => {
      // Picked commands must also wait for pending attachments to acquire paths.
      const pending = attachments.some((attachment) => attachment.pending)
      if (!structuredTransport || pending || annotations?.isDirty()) {
        return false
      }
      if (!admitNativeChatPastedText(draftScopeKey, text, structuredTransport.onError)) {
        return false
      }
      const submitted = readNativeChatComposerDraft(draftScopeKey)
      const submittedText = text
      text = projectNativeChatPastedText(text, submitted.pastedTextFiles)
      const pickedModeSkill = promptHasInteractionModeSkill(agent, text, submitted.document)
      const { hostCommand, interactionPrefix } = classifyNativeChatStructuredSubmission(
        agent,
        text,
        pickedModeSkill,
        structuredTransport
      )
      if (interactionPrefix && pendingModeScopeRef.current === draftScopeKey) {
        return false
      }
      // Blocked hosts cannot take turns/conversation commands; option commands only configure later turns.
      if (
        structuredTransport.sendBlockedReason !== undefined &&
        (!hostCommand || structuredAgentSessionCommandChangesConversation(text, agent))
      ) {
        showOrcaAwayNow()
        structuredTransport.onError(structuredTransport.sendBlockedReason)
        return false
      }
      const imageBlock = structuredComposerImageBlock(attachments, hostCommand)
      if (imageBlock) {
        structuredTransport.onError(imageBlock)
        return false
      }
      // A conversation command reveals at the press, not after its round trip; options move nothing.
      if (hostCommand && structuredAgentSessionCommandChangesConversation(text, agent)) {
        structuredTransport.onSubmitted?.()
      }
      const isCurrent = structuredTransport.capturePresentation()
      const revealAdmitted =
        structuredTransport.captureAdmittedReveal?.() ?? structuredTransport.onSubmitted
      if (
        mayHoldAgentReferences(submittedText) &&
        (!hostCommand ||
          (structuredTransport.threadGoal && isStructuredAgentSessionGoalCommand(text)))
      ) {
        text = serializeNativeChatAgentReferences(
          submittedText,
          submitted.document,
          submitted.pastedTextFiles,
          hostCommand ? 'goal' : 'message'
        )
      }
      if (interactionPrefix) {
        text = parseAgentSessionInteractionCommand(agent, text)?.prompt ?? interactionPrefix.prompt
      }
      // A reply is part of the message, quoted once here. Only a listed command (the chat's own or
      // the agent's, such as /review) and a picked mode skill go without it, keeping it for the next
      // message: words that merely start like one, such as a path or $HOME, are a message.
      const command = hostCommand || classifySend(text) === 'command'
      const expanded = !command && !pickedModeSkill ? annotations?.expand(text) : null
      const quoted = addressNativeChatReply(structuredTransport, {
        text: expanded?.text ?? text,
        target: pickedModeSkill ? null : readNativeChatReplyTarget(draftScopeKey),
        command,
        hasAttachments: attachments.length > 0,
        agent
      })
      if ('error' in quoted) {
        if (expanded) {
          updateNativeChatComposerDraft(draftScopeKey, expanded.asDraft(submitted), 'immediate')
        }
        structuredTransport.onError(quoted.error)
        return false
      }
      const { reply } = quoted
      text = quoted.text
      const submission = captureNativeChatComposerSubmission(draftScopeKey)
      let consumed = false
      let replyTakenAt: number | undefined
      let completeAddition = false
      submission.stopObserving = subscribeToNativeChatComposerDraftAppend(
        draftScopeKey,
        (addition) => {
          if (typeof addition !== 'function' && addition.document !== undefined) {
            completeAddition = true
          }
        }
      )
      const stagedInput =
        !hostCommand &&
        (!structuredTransport.attachmentStagingScope || structuredTransport.sessionPending) &&
        (hasNativeChatStagedFiles(draftScopeKey) ||
          (structuredTransport.runtimeEnvironmentId !== null &&
            hasRestoredNativeChatDraftPaths(draftScopeKey)))
          ? captureNativeChatStagedInput(draftScopeKey, { text, attachments })
          : undefined
      let transferred = false
      const consume = () => {
        // A round trip may outlast edits in any composer for this conversation; remove only the submitted content.
        const submitted = submission.draft
        if (!submitted || consumed) {
          return
        }
        consumed = true
        // Only the reply this send captured; a newer Reply picked meanwhile stays.
        // Custody only if this send really took its reply; one picked meanwhile stays the user's.
        if (settleNativeChatReplySend(draftScopeKey, reply?.id) && reply) {
          replyTakenAt = nativeChatReplyCustody(draftScopeKey)
        }
        const left = nativeChatComposerDraftLeftAfterSend(
          readNativeChatComposerDraft(draftScopeKey),
          submitted
        )
        if (!left) {
          return
        }
        if (completeAddition) {
          updateNativeChatComposerDraft(
            draftScopeKey,
            { ...left, document: left.document },
            'immediate'
          )
        }
        if (hostCommand && !isCurrent()) {
          if (!completeAddition) {
            updateNativeChatComposerDraft(
              draftScopeKey,
              { text: left.text, document: undefined, images: left.images },
              'immediate'
            )
          }
          return
        }
        updateNativeChatComposerDraft(draftScopeKey, { images: left.images }, 'immediate')
        // A live composition owns the field, which drops the sent text once it settles.
        // Only for the shown draft: a send that finishes after a switch must not touch that record.
        const composing = shownScopeRef.current === draftScopeKey && isComposing()
        if (composing && composingSubmissionRef) {
          composingSubmissionRef.current = { scopeKey: draftScopeKey, text: submitted.text }
        }
        setDraft(composing ? '' : left.text)
        setCaret(composing ? 0 : left.text.length)
        clearSkillOrigin()
      }
      const returnDraft = () => {
        const current = readNativeChatComposerDraft(draftScopeKey)
        // A refused command returns only to an empty composer.
        const empty = current.text.trim() === '' && !current.images.length
        if (expanded && submission.draft) {
          submission.draft = { ...submission.draft, ...expanded.asDraft(submission.draft) }
        }
        const recover = consumed && (!hostCommand || empty)
        finishNativeChatComposerSubmission(draftScopeKey, submission, recover)
        if (reply && replyTakenAt !== undefined) {
          restoreNativeChatReplyTarget(draftScopeKey, reply, replyTakenAt)
        }
      }
      const targetSelection = structuredTransport.harnessSwitch?.targetSelection
      if (interactionPrefix) {
        pendingModeScopeRef.current = draftScopeKey
      }
      if (expanded) {
        consume()
      }
      return dispatchNativeChatStructuredComposerText(
        structuredTransport,
        text,
        attachments,
        promptSkillRefs(submission.draft?.document),
        {
          ...intent,
          ...(structuredTransport.sessionPending ? { onLaunchAbandoned: returnDraft } : {}),
          ...(interactionPrefix ? { interactionModeCommand: interactionPrefix.token } : {}),
          ...(targetSelection ? { targetSelection } : {}),
          ...(stagedInput && {
            prepareAttachments: (input, _, controls) =>
              stagedInput.prepare(input, structuredTransport, controls),
            onSettled: () => stagedInput.release()
          }),
          // Read if the message comes back: only a reply this send took, still undecided since, returns.
          ...(reply ? { replyCustody: () => replyTakenAt ?? null } : {})
        },
        structuredTransport.keepDraftUntilAccepted ? undefined : consume
      )
        .then(({ accepted, error, refusedWhile, revealsTranscript }) => {
          if (!hostCommand || isCurrent()) {
            structuredTransport.onError(error, refusedWhile ? { refusedWhile } : undefined)
          }
          if (!accepted) {
            returnDraft()
            return false
          }
          transferred = true
          completeNativeChatStructuredUserAction(
            agent,
            structuredTransport,
            revealsTranscript && (!hostCommand || isCurrent()) ? revealAdmitted : undefined
          )
          consume()
          forgetRemovedNativeChatStagedFiles(currentDraftScope(draftScopeKey))
          return true
        })
        .catch((error) => {
          returnDraft()
          if (hostCommand && !isCurrent()) {
            return false
          }
          const notice = nativeChatStructuredSendFailureNotice(agent, hostCommand, error)
          structuredTransport.onError(notice.text, { errorText: notice.errorText })
          return false
        })
        .finally(() => {
          if (interactionPrefix && pendingModeScopeRef.current === draftScopeKey) {
            pendingModeScopeRef.current = null
          }
          if (!transferred) {
            stagedInput?.release()
          }
          finishNativeChatComposerSubmission(draftScopeKey, submission)
        })
    },
    [
      agent,
      annotations,
      classifySend,
      clearSkillOrigin,
      draftScopeKey,
      imageAttachments,
      isComposing,
      composingSubmissionRef,
      setCaret,
      setDraft,
      structuredTransport
    ]
  )
}
