import { randomBytes } from 'node:crypto'
import type { HtmlPreviewLink } from '../../../shared/file-preview/html-host'
import { resolveAdvertisedPairingEndpoint } from '../rpc/server/pairing/network/pairing-endpoint'
import { resolveDirectDownload, resolvePreviewFiles, type PreviewFiles } from './html-preview-path'
import { nativeChatScratchRootFor } from '../../native-chat/conversation-files/native-chat-scratch-folder'
import { getProfileUserDataPath } from '../../orca-profiles/profile-storage-paths'
import { fontLoader } from './ultraplan/ultraplan-font'
import { UltraplanService } from './ultraplan/ultraplan-service'

const TTL_SECONDS = 3600
const MAX_PREVIEWS = 256

export type HtmlPreview = PreviewFiles & {
  id: string
  expiresAt: number
  timeout: NodeJS.Timeout
}

export type HtmlPreviewRpcContext = { htmlPreviews?: HtmlPreviewRegistry }

export class HtmlPreviewRegistry {
  private readonly previews = new Map<string, HtmlPreview>()
  private base: URL | undefined
  // Plan reviews share the preview prefix but live in session scratch folders, not this registry.
  readonly ultraplan: UltraplanService

  constructor(
    scratchRoot: () => string = () => nativeChatScratchRootFor(getProfileUserDataPath()),
    webClientRoot?: string
  ) {
    this.ultraplan = new UltraplanService(scratchRoot, () => this.base, fontLoader(webClientRoot))
  }

  setEndpoint(boundEndpoint: string, advertisedAddress: string | null): void {
    const result = resolveAdvertisedPairingEndpoint(boundEndpoint, advertisedAddress)
    if (!result.ok) {
      this.base = undefined
      return
    }
    const url = new URL(result.endpoint)
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
    url.search = ''
    url.pathname = url.pathname.replace(/\/?$/, '/preview/')
    this.base = url
  }

  get prefix(): string | undefined {
    return this.base?.pathname
  }

  async host(
    workspace: string,
    path: string,
    entry?: string,
    downloads?: string[],
    cite?: boolean
  ): Promise<HtmlPreviewLink> {
    return this.create(await resolvePreviewFiles(workspace, path, entry, downloads, cite))
  }

  async hostDownload(workspace: string, path: string): Promise<HtmlPreviewLink> {
    return this.create(await resolveDirectDownload(workspace, path))
  }

  private create(files: PreviewFiles): HtmlPreviewLink {
    if (!this.base) {
      throw new Error(
        'HTML previews require an active orcad web server with a valid pairing address.'
      )
    }
    if (this.previews.size >= MAX_PREVIEWS) {
      throw new Error('Too many HTML previews. Revoke an existing link first.')
    }
    const id = randomBytes(24).toString('hex')
    const preview = {
      ...files,
      id,
      expiresAt: Date.now() + TTL_SECONDS * 1000,
      timeout: setTimeout(() => this.revoke(id), TTL_SECONDS * 1000).unref()
    }
    this.previews.set(id, preview)
    return this.link(preview)
  }

  private link(preview: HtmlPreview): HtmlPreviewLink {
    const { id, entry, expiresAt } = preview
    const url = new URL(`${id}/${entry.split('/').map(encodeURIComponent).join('/')}`, this.base)
    return {
      id,
      entry,
      url: url.href,
      expiresAt: new Date(expiresAt).toISOString(),
      ttlSeconds: TTL_SECONDS
    }
  }

  get(id: string): HtmlPreview | undefined {
    const preview = this.previews.get(id)
    if (preview && preview.expiresAt <= Date.now()) {
      this.revoke(id)
      return undefined
    }
    return preview
  }

  renew(preview: HtmlPreview): void {
    if (this.get(preview.id) === preview) {
      preview.expiresAt = Date.now() + TTL_SECONDS * 1000
      preview.timeout.refresh()
    }
  }

  list(): HtmlPreviewLink[] {
    return Array.from(this.previews.values())
      .filter((p) => this.get(p.id))
      .map((p) => this.link(p))
  }

  revoke(id: string): boolean {
    const preview = this.previews.get(id)
    if (!preview) {
      return false
    }
    clearTimeout(preview.timeout)
    return this.previews.delete(id)
  }

  clear(): void {
    this.base = undefined
    this.ultraplan.clear()
    for (const id of this.previews.keys()) {
      this.revoke(id)
    }
  }
}
