import { createContext } from 'react'
import { COMPOSER_INSET_TOP } from '../field/mobile-native-chat-composer-styles'

/** The idle pill's height, which the wave takes over. */
export const HOLD_WAVE_HEIGHT = 56

/** From the composer's top to the bottom of the screen, which the glow covers under its words. */
export const HoldToTalkFootContext = createContext(COMPOSER_INSET_TOP + HOLD_WAVE_HEIGHT)
