// Find review rounds across session folders so an agent can recover a review id it lost track of.
import type {
  UltraplanDocument,
  UltraplanListedReview
} from '../../../../shared/file-preview/ultraplan-contract'
import type { UltraplanLocation, UltraplanStore } from './ultraplan-store'
import { seriesOf } from './ultraplan-versions'

export type UltraplanListedSession = { folder: string; sessionId: string; name?: string }

function byAge(a: UltraplanDocument, b: UltraplanDocument): number {
  return a.createdAt.localeCompare(b.createdAt) || a.reviewId.localeCompare(b.reviewId)
}

async function sessionReviews(
  store: UltraplanStore,
  urlFor: (location: UltraplanLocation) => string,
  session: UltraplanListedSession
): Promise<UltraplanListedReview[]> {
  const ids = await store.reviewIds(session.folder)
  const documents = (
    await Promise.all(
      ids.map((reviewId) => store.read({ folder: session.folder, reviewId }).catch(() => null))
    )
  ).filter((document): document is UltraplanDocument => document !== null)
  const series = new Map<string, UltraplanDocument[]>()
  for (const document of documents) {
    const rounds = series.get(seriesOf(document)) ?? []
    rounds.push(document)
    series.set(seriesOf(document), rounds)
  }
  return [...series.values()].flatMap((rounds) => {
    rounds.sort(byAge)
    return rounds.map((document, index) => ({
      reviewId: document.reviewId,
      url: urlFor({ folder: session.folder, reviewId: document.reviewId }),
      title: document.title,
      state: document.state,
      latest: index === rounds.length - 1,
      version: index + 1,
      versions: rounds.length,
      createdAt: document.createdAt,
      ...(document.collectedAt ? { collectedAt: document.collectedAt } : {}),
      comments: document.comments.length,
      sessionId: session.sessionId,
      ...(session.name ? { sessionName: session.name } : {})
    }))
  })
}

/** Every round in these sessions, newest first; `open` keeps only rounds not yet collected. */
export async function listReviews(
  store: UltraplanStore,
  urlFor: (location: UltraplanLocation) => string,
  sessions: readonly UltraplanListedSession[],
  open: boolean
): Promise<UltraplanListedReview[]> {
  const found = (
    await Promise.all(sessions.map((session) => sessionReviews(store, urlFor, session)))
  ).flat()
  return found
    .filter((review) => !open || review.state === 'open')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.reviewId.localeCompare(b.reviewId))
}
