import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { usePathname, useRouter } from 'expo-router'
import { OrcaQuickActions } from '../../modules/orca-quick-actions/src'
import { shownNow } from '../account/computers/use-account-computers'
import { useOpenBotHome } from '../bots/chats/use-open-bot-home'
import { botLinkPublishGeneration, subscribeToPendingBotLink } from '../bots/links/pending-bot-link'
import { withoutOtherSignIns } from '../host-catalog/host-metadata-store'
import { loadHostCatalog } from '../host-catalog/host-store'
import { NewWorkspaceLoadingDrawer } from '../new-workspace/NewWorkspaceLoadingDrawer'
import { useHostClient } from '../transport/connection/host-client-hooks'
import { takeQuickActionUrl } from './launch-quick-action'
import {
  clearQuickBot,
  publishQuickBot,
  readPendingQuickBot,
  subscribeToPendingQuickBot,
  type PendingQuickBot
} from './pending-quick-bot'
import { parseQuickBotLink, type QuickBotTarget } from './quick-bot-link'

// Past this the bot opens from what the phone stored, and says its computer can't be reached.
const CONNECT_WAIT_MS = 6_000

/** The menu can outlive a pairing or a sign-in. */
async function isShownHost(hostId: string): Promise<boolean> {
  const stored = await withoutOtherSignIns(await loadHostCatalog())
  return shownNow(stored).some((host) => host.id === hostId)
}

/** Opens the bot chosen from the app icon's menu. */
export function QuickBotRouter() {
  const router = useRouter()
  const pathname = usePathname()
  const openBotHome = useOpenBotHome({ standalone: true })
  const pending = useSyncExternalStore(subscribeToPendingQuickBot, readPendingQuickBot)
  const [ready, setReady] = useState<PendingQuickBot | null>(null)
  const atHome = useRef(false)
  const wasHome = useRef(false)

  const take = useEffectEvent(() => {
    const url = takeQuickActionUrl()
    const target = url === null ? null : parseQuickBotLink(url)
    if (target) {
      publishQuickBot(target)
    }
  })
  useEffect(() => {
    // Subscribed before the read, so a tap between the two isn't left unread.
    const subscription = OrcaQuickActions?.addListener('onQuickAction', take)
    take()
    return () => subscription?.remove()
  }, [])

  const admit = useEffectEvent((next: PendingQuickBot) => {
    void isShownHost(next.target.pairedHostId)
      .catch(() => false)
      .then((shown) => {
        if (readPendingQuickBot() !== next) {
          return
        }
        if (!shown) {
          clearQuickBot(next.id)
          return
        }
        wasHome.current = false
        router.dismissTo('/')
        setReady(next)
      })
  })
  useEffect(() => {
    if (pending) {
      admit(pending)
    }
  }, [pending])

  // A bot link is a newer choice.
  useEffect(() => {
    if (!ready) {
      return
    }
    const links = botLinkPublishGeneration()
    return subscribeToPendingBotLink(() => {
      if (botLinkPublishGeneration() !== links) {
        clearQuickBot(ready.id)
      }
    })
  }, [ready])

  // Going anywhere else while it opens drops it. Ahead of every effect that opens, which ask.
  useLayoutEffect(() => {
    atHome.current = pathname === '/'
    if (atHome.current) {
      wasHome.current = true
    } else if (wasHome.current && ready) {
      clearQuickBot(ready.id)
    }
  }, [pathname, ready])

  const open = useCallback(
    (next: PendingQuickBot, connected: boolean, onWaiting: (waiting: boolean) => void) => {
      const links = botLinkPublishGeneration()
      const current = (): boolean =>
        readPendingQuickBot() === next && atHome.current && botLinkPublishGeneration() === links
      const { target } = next
      openBotHome(target, botOf(target), {
        current,
        ...(connected ? { onWaiting } : { offline: true })
      })
      if (!connected) {
        clearQuickBot(next.id)
      }
    },
    [openBotHome]
  )

  return ready && ready === pending && pathname === '/' ? (
    <OpenQuickBot key={ready.id} pending={ready} open={open} />
  ) : null
}

const botOf = ({ botId, name, folderWorkspaceId }: QuickBotTarget) => ({
  id: botId,
  name,
  folderWorkspaceId
})

function OpenQuickBot({
  pending,
  open
}: {
  pending: PendingQuickBot
  open: (next: PendingQuickBot, connected: boolean, onWaiting: (waiting: boolean) => void) => void
}) {
  // Holds the computer's connection, which a cold start has not opened yet.
  const { state } = useHostClient(pending.target.pairedHostId)
  const started = useRef(false)
  const start = useEffectEvent((connected: boolean) => {
    if (!started.current) {
      started.current = true
      open(pending, connected, (waiting) => {
        if (!waiting) {
          clearQuickBot(pending.id)
        }
      })
    }
  })
  const connected = state === 'connected'
  useEffect(() => {
    if (connected) {
      start(true)
      return
    }
    const timer = setTimeout(() => start(false), CONNECT_WAIT_MS)
    return () => clearTimeout(timer)
  }, [connected])
  return (
    <NewWorkspaceLoadingDrawer visible download={null} onCancel={() => clearQuickBot(pending.id)} />
  )
}
