import { resolveFileExplorerPath, requireLocalRuntimeFileRoute } from '../../../files/file-target'
import { notShared, defineMethod, type RpcContext } from '../../core'
import { remoteFileContentBudget } from './files-remote-content-budget'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import { nativeChatScratchFolderName } from '../../../../native-chat/conversation-files/native-chat-scratch-folder'
import { requireInstalledStructuredHost } from '../structured-sessions/creation/structured-agent-session-gate'
import { parsePlanMarkdown } from '../../../html-preview/ultraplan/ultraplan-markdown'
import { validateBlocks } from '../../../html-preview/ultraplan/ultraplan-document'
import { listReviews } from '../../../html-preview/ultraplan/ultraplan-list'
import {
  ULTRAPLAN_DEFAULT_LISTED_SESSIONS,
  type UltraplanListResult
} from '#shared/file-preview/ultraplan-contract'
import {
  FileHostHtml,
  FileUltraplanCollect,
  FileUltraplanList,
  FileUltraplanPublish,
  FileUnhostHtml,
  DocPreviewFileRead,
  DocPreviewFileReadChunk
} from '#shared/rpc-contract/filesystem/files-params'

function htmlPreviews(context: RpcContext) {
  if (!context.htmlPreviews) {
    throw new Error('HTML previews require a running orcad web server.')
  }
  return context.htmlPreviews
}

/** The scratch folder of a chat session that runs on this host; its plan reviews live beneath it. */
async function sessionScratchFolder(context: RpcContext, sessionId: string): Promise<string> {
  const host = await requireInstalledStructuredHost(context)
  const record = host.deps.store.getConversation(sessionId)
  if (!record) {
    throw new Error(
      `No Orca agent session ${sessionId} exists on this host. Run this from an Orca chat session or pass --session.`
    )
  }
  if (record.location.executionHostId !== LOCAL_EXECUTION_HOST_ID || record.location.wslDistro) {
    throw new Error('Ultraplan reviews are only available for sessions that run on this host.')
  }
  return nativeChatScratchFolderName(sessionId)
}

export const FILE_PREVIEW_METHODS = [
  defineMethod({
    name: 'files.ultraplanPublish',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: FileUltraplanPublish,
    handler: async (params, context) => {
      const service = htmlPreviews(context).ultraplan
      const folder = await sessionScratchFolder(context, params.sessionId)
      const parsed =
        params.markdown !== undefined
          ? parsePlanMarkdown(params.markdown)
          : { title: undefined, blocks: validateBlocks(params.blocks) }
      if (!parsed.blocks.length) {
        throw new Error('The plan is empty.')
      }
      return service.publish(
        folder,
        params.title ?? parsed.title ?? '',
        parsed.blocks,
        params.revises
      )
    }
  }),
  defineMethod({
    name: 'files.ultraplanCollect',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: FileUltraplanCollect,
    handler: async (params, context) => {
      const service = htmlPreviews(context).ultraplan
      const folder =
        params.sessionId === undefined
          ? undefined
          : await sessionScratchFolder(context, params.sessionId)
      return service.collect(params.reviewId, folder)
    }
  }),
  defineMethod({
    name: 'files.ultraplanList',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: FileUltraplanList,
    handler: async (params, context): Promise<UltraplanListResult> => {
      const service = htmlPreviews(context).ultraplan
      const host = await requireInstalledStructuredHost(context)
      const local = host.deps.store
        .listConversations()
        .filter(
          (record) =>
            record.location.executionHostId === LOCAL_EXECUTION_HOST_ID &&
            !record.location.wslDistro &&
            (params.sessionId === undefined || record.sessionId === params.sessionId)
        )
      if (params.sessionId !== undefined && local.length === 0) {
        await sessionScratchFolder(context, params.sessionId)
      }
      const searched = [...local]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, params.sessions ?? ULTRAPLAN_DEFAULT_LISTED_SESSIONS)
      const reviews = await listReviews(
        service.store,
        (location) => service.urlFor(location),
        searched.map((record) => ({
          folder: nativeChatScratchFolderName(record.sessionId),
          sessionId: record.sessionId,
          ...(record.conversationName ? { name: record.conversationName } : {})
        })),
        params.open === true
      )
      return { reviews, sessionsSearched: searched.length, sessionsTotal: local.length }
    }
  }),
  defineMethod({
    name: 'files.hostHtml',
    ...notShared('workspace'),
    callers: {
      phone: 'execution-host',
      phoneTaskFiles: true,
      teammate: 'refused'
    },
    params: FileHostHtml,
    handler: async (params, context) => {
      const registry = htmlPreviews(context)
      const target = await resolveFileExplorerPath(
        context.runtime.parts.commands,
        params.worktree,
        params.relativePath
      )
      requireLocalRuntimeFileRoute(target)
      if (params.downloadOnly) {
        return registry.hostDownload(target.worktree.path, target.path)
      }
      return registry.host(
        target.worktree.path,
        target.path,
        params.entry,
        params.downloads,
        params.cite
      )
    }
  }),
  defineMethod({
    name: 'files.listHtmlPreviews',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: (_params, context) => htmlPreviews(context).list()
  }),
  defineMethod({
    name: 'files.unhostHtml',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: 'refused' },
    params: FileUnhostHtml,
    handler: (params, context) => ({ revoked: htmlPreviews(context).revoke(params.id) })
  }),
  defineMethod({
    name: 'files.readDocPreview',
    ...notShared('workspace'),
    callers: {
      phone: 'execution-host',
      phoneTaskFiles: true,
      teammate: { class: 'scoped', hostWindow: 'none' }
    },
    params: DocPreviewFileRead,
    handler: async (params, { runtime, clientKind, requestId }) =>
      runtime.readDocPreviewFile(
        params.worktree,
        params.relativePath,
        params.entryRelativePath,
        params.implicitRootRelativePath,
        params.authorizedRootRelativePaths,
        remoteFileContentBudget(clientKind, requestId)
      )
  }),
  defineMethod({
    name: 'files.readDocPreviewChunk',
    ...notShared('workspace'),
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none' } },
    params: DocPreviewFileReadChunk,
    handler: async (params, { runtime }) =>
      runtime.readDocPreviewChunk(
        params.worktree,
        params.relativePath,
        params.entryRelativePath,
        params.implicitRootRelativePath,
        params.authorizedRootRelativePaths,
        params.offset,
        params.length,
        { media: params.media, streamHtml: params.streamHtml }
      )
  })
] as const
