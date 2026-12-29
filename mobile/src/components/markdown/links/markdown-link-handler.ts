import { createContext } from 'react'
import { openExternalLink } from '../../../platform/external-links/external-link'

// Screens that offer choices for a tapped web link provide this; elsewhere the system browser opens it.
export const MarkdownLinkHandlerContext = createContext<(url: string) => void>(openExternalLink)

/** Provide this where links only read as text: no link opens, mail and `item:<n>` ones included. */
export const ignoreMarkdownLink = (): void => {}
