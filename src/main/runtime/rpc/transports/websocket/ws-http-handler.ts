import type { RequestListener } from 'node:http'
import type { HtmlPreviewRegistry } from '../../../html-preview/html-preview-registry'
import { withHtmlPreviews } from '../../../html-preview/html-preview-handler'
import {
  withAgentStatusApi,
  type AgentStatusApiHandlerOptions
} from '../../../agent-status-api/agent-status-api-handler'
import { answerWithoutWebClient, createStaticWebClientHandler } from './static-web-client-handler'

export type WebSocketHttpHandlerOptions = {
  staticRoot?: string
  htmlPreviews?: HtmlPreviewRegistry
  agentStatusApi?: AgentStatusApiHandlerOptions
}

export function createWebSocketHttpHandler({
  staticRoot,
  htmlPreviews,
  agentStatusApi
}: WebSocketHttpHandlerOptions): RequestListener {
  const web = staticRoot ? createStaticWebClientHandler(staticRoot) : answerWithoutWebClient
  const withPreviews = htmlPreviews ? withHtmlPreviews(htmlPreviews, web) : web
  return agentStatusApi ? withAgentStatusApi(agentStatusApi, withPreviews) : withPreviews
}
