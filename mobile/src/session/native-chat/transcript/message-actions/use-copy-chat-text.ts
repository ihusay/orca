import { Alert } from 'react-native'
import { translate } from '../../../../i18n/mobile-i18n'
import { useClipboardWriter } from '../../../../platform/clipboard/clipboard'
import { triggerError } from '../../../../platform/haptics/haptics'

/** Copy is silent; only a failure buzzes. */
export function useCopyChatText(): (value: string) => void {
  const clipboard = useClipboardWriter()
  return (value) => {
    void clipboard.writeText(value).catch((error: unknown) => {
      triggerError()
      Alert.alert(
        translate('chat.messageActionsSheet.copyFailed', 'Copy failed'),
        error instanceof Error
          ? error.message
          : translate(
              'chat.messageActionsSheet.clipboardRejected',
              'The clipboard rejected the text.'
            )
      )
    })
  }
}
