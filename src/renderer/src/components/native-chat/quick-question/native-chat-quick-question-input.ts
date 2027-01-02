/** Inside the quick question's card, input belongs to the card's own box and never to the chat's. */
export function nativeChatQuickQuestionInputAt(
  target: EventTarget | null
): HTMLTextAreaElement | null {
  return target instanceof Element
    ? (target.closest('[data-native-chat-quick-question]')?.querySelector('textarea') ?? null)
    : null
}
