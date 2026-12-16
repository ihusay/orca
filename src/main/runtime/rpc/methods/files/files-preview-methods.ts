import { resolveFileExplorerPath, requireLocalRuntimeFileRoute } from '../../../files/file-target'
import { notShared, defineMethod, type RpcContext } from '../../core'
import { remoteFileContentBudget } from './files-remote-content-budget'
import {
  FileHostHtml,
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

export const FILE_PREVIEW_METHODS = [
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
        context.runtime,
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
