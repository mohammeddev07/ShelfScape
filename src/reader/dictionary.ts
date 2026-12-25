export interface DefinitionResult {
  word: string
  phonetic?: string
  partOfSpeech?: string
  definition: string
  example?: string
  offline?: boolean
}

interface DictionaryApiEntry {
  word?: string
  phonetic?: string
  phonetics?: { text?: string }[]
  meanings?: {
    partOfSpeech?: string
    definitions?: {
      definition?: string
      example?: string
    }[]
  }[]
}

/** Extracts the first clean alphabetic word (up to 32 chars) suitable for dictionary lookup. */
export function extractLookupWord(text: string): string {
  const match = text.match(/[A-Za-z\u00C0-\u024F]+(?:['’-][A-Za-z\u00C0-\u024F]+)*/)
  if (!match) return ''
  return match[0].slice(0, 32)
}

/** Looks up an English word via dictionaryapi.dev with graceful offline and 404 fallbacks. */
export async function lookupWord(word: string, signal?: AbortSignal): Promise<DefinitionResult> {
  const clean = extractLookupWord(word)
  if (!clean) {
    return {
      word: word.trim().slice(0, 32),
      definition: 'Select a word to look up its definition.',
    }
  }

  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean.toLowerCase())}`,
      { signal },
    )

    if (res.status === 404) {
      return {
        word: clean,
        definition: `No dictionary definition found for “${clean}”.`,
      }
    }

    if (!res.ok) {
      return {
        word: clean,
        definition: 'The dictionary service is temporarily unavailable. Try again shortly.',
        offline: true,
      }
    }

    const data = (await res.json()) as unknown
    if (!Array.isArray(data) || data.length === 0) {
      return {
        word: clean,
        definition: `No dictionary definition found for “${clean}”.`,
      }
    }

    const entry = data[0] as DictionaryApiEntry
    const phonetic =
      entry.phonetic?.trim() ||
      entry.phonetics?.find((p) => p.text && p.text.trim().length > 0)?.text?.trim()
    const meaning = entry.meanings?.find((m) => m.definitions && m.definitions.length > 0)
    const firstDef = meaning?.definitions?.[0]

    if (!firstDef?.definition) {
      return {
        word: entry.word || clean,
        phonetic,
        definition: `No dictionary definition found for “${clean}”.`,
      }
    }

    return {
      word: entry.word || clean,
      phonetic,
      partOfSpeech: meaning?.partOfSpeech,
      definition: firstDef.definition,
      example: firstDef.example,
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
    return {
      word: clean,
      definition: 'Dictionary lookup is unavailable offline. Reconnect to look up words.',
      offline: true,
    }
  }
}
