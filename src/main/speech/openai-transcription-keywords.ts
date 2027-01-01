// OpenAI rejects the whole request when any keyword holds one of these.
const KEYWORD_FORBIDDEN_CHARACTERS = /[<>\r\n]/
// OpenAI's multipart parser caps total form parts near 1,000; leave room for model, languages[], and file.
const MAX_OPENAI_KEYWORDS = 900

/** The dictionary terms OpenAI accepts as `keywords`, in order. */
export function usableOpenAiKeywords(vocabulary: readonly string[]): string[] {
  return vocabulary
    .filter((term) => term.trim() && !KEYWORD_FORBIDDEN_CHARACTERS.test(term))
    .slice(0, MAX_OPENAI_KEYWORDS)
    .map((term) => term.trim())
}
