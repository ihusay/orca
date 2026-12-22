// Comment writes from readers: add, and edit or delete by the session that wrote the comment.
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  ULTRAPLAN_MAX_COMMENTS,
  type UltraplanComment,
  type UltraplanDocument
} from '#shared/file-preview/ultraplan-contract'
import {
  isCommentId,
  validateAnchor,
  validateAuthor,
  validateCommentText
} from './ultraplan-document'
import { clientAddress, readJson, reply, type RateLimiter } from './ultraplan-http'
import type { UltraplanLive } from './ultraplan-live'
import { ensureSession, ownerOf, publicComment, readSession } from './ultraplan-owner'
import { UltraplanError, type UltraplanLocation, type UltraplanStore } from './ultraplan-store'
import { latestRound } from './ultraplan-versions'

export type CommentContext = {
  store: UltraplanStore
  live: UltraplanLive
  limits: RateLimiter
}

function invalid(error: unknown): UltraplanError {
  return new UltraplanError(400, error instanceof Error ? error.message : 'Invalid comment.')
}

function requireOpen(document: UltraplanDocument): void {
  if (document.state !== 'open') {
    throw new UltraplanError(409, 'This review was collected and is now read-only.')
  }
}

function nextRevision(
  document: UltraplanDocument,
  comments: UltraplanComment[]
): UltraplanDocument {
  return { ...document, revision: document.revision + 1, comments }
}

/** Append a reader comment. Retrying a comment id returns the stored comment instead of a duplicate. */
export async function addComment(
  context: CommentContext,
  location: UltraplanLocation,
  input: Record<string, unknown>,
  admit: () => void,
  owner?: string
): Promise<{ document: UltraplanDocument; comment: UltraplanComment; duplicate: boolean }> {
  let comment: UltraplanComment | undefined
  let duplicate = false
  const document = await context.store.commit(
    location,
    (current) => {
      if (!isCommentId(input.id)) {
        throw new UltraplanError(400, 'Invalid comment id.')
      }
      const existing = current.comments.find((item) => item.id === input.id)
      if (existing) {
        comment = existing
        duplicate = true
        return undefined
      }
      if (current.state !== 'open') {
        throw new UltraplanError(409, 'This review was collected and no longer accepts comments.')
      }
      if (current.comments.length >= ULTRAPLAN_MAX_COMMENTS) {
        throw new UltraplanError(409, 'This review has reached its comment limit.')
      }
      // Rate limits count only new comments on a live review, never retries or missing reviews.
      admit()
      try {
        comment = {
          id: input.id,
          author: validateAuthor(input.author),
          text: validateCommentText(input.text),
          createdAt: new Date().toISOString()
        }
        if (input.anchor !== undefined && input.anchor !== null) {
          comment.anchor = validateAnchor(input.anchor, current.blocks)
        }
      } catch (error) {
        throw invalid(error)
      }
      if (owner) {
        comment.owner = owner
      }
      return nextRevision(current, [...current.comments, comment])
    },
    (next) => {
      context.live.broadcast(location, 'comment', {
        revision: next.revision,
        comment: publicComment(comment!)
      })
    }
  )
  return { document, comment: comment!, duplicate }
}

/** Edit (with `text`) or delete (without) a comment that `session` wrote. */
export async function changeComment(
  context: CommentContext,
  location: UltraplanLocation,
  id: string,
  session: string | undefined,
  text?: string
): Promise<{ document: UltraplanDocument; comment?: UltraplanComment }> {
  let changed: UltraplanComment | undefined
  const document = await context.store.commit(
    location,
    (current) => {
      requireOpen(current)
      const target = current.comments.find((comment) => comment.id === id)
      if (!target) {
        throw new UltraplanError(404, 'This comment was already deleted.')
      }
      if (!session || !target.owner || target.owner !== ownerOf(session)) {
        throw new UltraplanError(403, 'You can only change comments you wrote in this browser.')
      }
      if (text === undefined) {
        return nextRevision(
          current,
          current.comments.filter((comment) => comment.id !== id)
        )
      }
      const edited = { ...target, text, editedAt: new Date().toISOString() }
      changed = edited
      return nextRevision(
        current,
        current.comments.map((comment) => (comment.id === id ? edited : comment))
      )
    },
    (next) => {
      context.live.broadcast(
        location,
        changed ? 'comment-edit' : 'comment-delete',
        changed
          ? { revision: next.revision, comment: publicComment(changed) }
          : { revision: next.revision, id }
      )
    }
  )
  return { document, comment: changed }
}

/** Only the newest round of a plan takes comments; earlier rounds are kept read-only for comparison. */
export async function requireLatest(
  store: UltraplanStore,
  location: UltraplanLocation
): Promise<void> {
  const latest = await latestRound(store, location)
  if (latest.reviewId !== location.reviewId) {
    throw new UltraplanError(409, 'A newer version of this plan exists. Open the latest version.')
  }
}

/** Serve POST `comments`, `comment-edit` and `comment-delete`. */
export async function handleCommentWrite(
  context: CommentContext,
  request: IncomingMessage,
  response: ServerResponse,
  location: UltraplanLocation,
  action: string,
  route: string
): Promise<void> {
  const body = await readJson(request, response)
  const review = `${location.folder}/${location.reviewId}`
  const client = `${review}|${clientAddress(request)}`
  // Bounds every attempt, refused ones included, before any disk read.
  if (!context.limits.allow(`${client}|write`, 240)) {
    throw new UltraplanError(429, 'Too many requests. Wait a minute and try again.')
  }
  // The check and the write share a lock with publishing, so none lands on a replaced round.
  const onLatest = <T>(write: () => Promise<T>, stored?: () => Promise<boolean>): Promise<T> =>
    context.store.serializedRounds(location.folder, async () => {
      try {
        await requireLatest(context.store, location)
      } catch (error) {
        if (!(await stored?.())) {
          throw error
        }
      }
      return write()
    })
  if (action === 'comments') {
    const session = ensureSession(request, response, route)
    const admit = (): void => {
      if (!context.limits.allow(client, 30) || !context.limits.allow(review, 300)) {
        throw new UltraplanError(429, 'Too many comments. Wait a minute and try again.')
      }
    }
    const result = await onLatest(
      () => addComment(context, location, body, admit, ownerOf(session)),
      // A retry whose first reply was lost gets its stored comment, even on a replaced round.
      async () =>
        (await context.store.read(location)).comments.some((comment) => comment.id === body.id)
    )
    reply(response, 200, {
      revision: result.document.revision,
      comment: publicComment(result.comment, session),
      duplicate: result.duplicate
    })
    return
  }
  if (!context.limits.allow(`${client}|change`, 60)) {
    throw new UltraplanError(429, 'Too many changes. Wait a minute and try again.')
  }
  const { id } = body
  if (!isCommentId(id)) {
    throw new UltraplanError(400, 'Invalid comment id.')
  }
  let text: string | undefined
  if (action === 'comment-edit') {
    try {
      text = validateCommentText(body.text)
    } catch (error) {
      throw invalid(error)
    }
  }
  const session = readSession(request)
  const result = await onLatest(() => changeComment(context, location, id, session, text))
  reply(response, 200, {
    revision: result.document.revision,
    ...(result.comment ? { comment: publicComment(result.comment, session) } : { id })
  })
}
