// Rounds of one plan share a series id, the first round's review id. Versions never leave their session folder.
import {
  ULTRAPLAN_REVIEW_ID,
  type UltraplanBlock,
  type UltraplanDocument,
  type UltraplanPublishResult,
  type UltraplanVersion
} from '#shared/file-preview/ultraplan-contract'
import {
  UltraplanError,
  type UltraplanLocation,
  type UltraplanRound,
  type UltraplanStore
} from './ultraplan-store'

export function seriesOf(document: UltraplanDocument): string {
  return document.series ?? document.reviewId
}

/** Publish a round; `revises` names the earlier round in the same session that this one replaces. */
export async function publishRound(
  store: UltraplanStore,
  urlFor: (location: UltraplanLocation) => string,
  input: { folder: string; title: string; blocks: UltraplanBlock[]; revises?: string }
): Promise<UltraplanPublishResult> {
  // Fails before writing anything when orcad has no public address.
  urlFor({ folder: input.folder, reviewId: '' })
  const { location, document, path } = await store.serializedRounds(input.folder, async () =>
    store.publish(
      input.folder,
      input.title,
      input.blocks,
      input.revises ? await lineageAfter(store, input.folder, input.revises) : undefined
    )
  )
  return {
    reviewId: location.reviewId,
    url: urlFor(location),
    title: document.title,
    state: document.state,
    path,
    blocks: document.blocks.length,
    series: seriesOf(document),
    ...(document.previous ? { previous: document.previous } : {})
  }
}

async function lineageAfter(
  store: UltraplanStore,
  folder: string,
  revises: string
): Promise<{ series: string; previous: string; after: string }> {
  if (!ULTRAPLAN_REVIEW_ID.test(revises)) {
    throw new UltraplanError(400, 'Invalid review id to revise.')
  }
  try {
    const previous = await store.read({ folder, reviewId: revises })
    return {
      series: seriesOf(previous),
      previous: previous.reviewId,
      after: previous.createdAt
    }
  } catch (error) {
    if (error instanceof UltraplanError && error.status === 404) {
      throw new UltraplanError(404, `Review ${revises} was not found in this session.`)
    }
    throw error
  }
}

/** The newest round of this review's plan. */
export async function latestRound(
  store: UltraplanStore,
  location: UltraplanLocation
): Promise<UltraplanRound> {
  const own = await store.roundOf(location)
  const ids = await store.reviewIds(location.folder)
  // Missing this review means the folder could not be listed, so a newer round may be hidden.
  if (!ids.includes(location.reviewId)) {
    throw new UltraplanError(503, 'This plan could not be read. Try again.')
  }
  const rounds = await Promise.all(
    ids.map((reviewId) =>
      store.roundOf({ folder: location.folder, reviewId }).catch((error: unknown) => {
        // A deleted or damaged file is no round; a disk error may be hiding the newest one.
        if (error instanceof UltraplanError) {
          return null
        }
        throw error
      })
    )
  )
  return rounds.reduce<UltraplanRound>(
    (latest, round) =>
      round && round.series === own.series && compareRounds(round, latest) > 0 ? round : latest,
    own
  )
}

function compareRounds(
  a: Pick<UltraplanRound, 'createdAt' | 'reviewId'>,
  b: Pick<UltraplanRound, 'createdAt' | 'reviewId'>
): number {
  return a.createdAt.localeCompare(b.createdAt) || a.reviewId.localeCompare(b.reviewId)
}

/** Every round in this review's series, oldest first. Other plans in the session stay hidden. */
export async function listVersions(
  store: UltraplanStore,
  location: UltraplanLocation
): Promise<UltraplanVersion[]> {
  const series = seriesOf(await store.read(location))
  const ids = await store.reviewIds(location.folder)
  const documents = await Promise.all(
    ids.map((reviewId) => store.read({ folder: location.folder, reviewId }).catch(() => null))
  )
  return documents
    .filter(
      (document): document is UltraplanDocument => !!document && seriesOf(document) === series
    )
    .map((document) => ({
      reviewId: document.reviewId,
      title: document.title,
      state: document.state,
      createdAt: document.createdAt,
      ...(document.collectedAt ? { collectedAt: document.collectedAt } : {}),
      comments: document.comments.length
    }))
    .sort(compareRounds)
}
