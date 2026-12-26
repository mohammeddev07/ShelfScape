export const TTS_SPEEDS = [0.8, 1.0, 1.25, 1.5, 1.75, 2.0] as const

const MAX_CHUNK_CHARS = 180

/** Returns true when the browser exposes the Web Speech synthesis API. */
export function isTtsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  )
}

/** Returns currently available SpeechSynthesis voices (empty array if unsupported). */
export function getVoices(): SpeechSynthesisVoice[] {
  if (!isTtsSupported()) return []
  try {
    return window.speechSynthesis.getVoices()
  } catch {
    return []
  }
}

/**
 * Picks the most reliable system/default voice across macOS, iOS, Android, Windows, and Chrome.
 * Prefers a localService voice matching the user's language so "System voice" never stalls on
 * unavailable remote voices or empty lang tags.
 */
export function pickDefaultVoice(voices: SpeechSynthesisVoice[], preferredLang?: string): SpeechSynthesisVoice | undefined {
  if (!voices.length) return undefined
  const lang = (preferredLang || (typeof navigator !== 'undefined' ? navigator.language : '') || 'en-US').toLowerCase()
  const base = lang.split('-')[0]

  return (
    voices.find((v) => v.default && v.localService && v.lang.toLowerCase().startsWith(base)) ??
    voices.find((v) => v.localService && v.lang.toLowerCase() === lang) ??
    voices.find((v) => v.localService && v.lang.toLowerCase().startsWith(base)) ??
    voices.find((v) => v.default) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(base)) ??
    voices[0]
  )
}

function chunkLongSegment(segment: string): string[] {
  if (segment.length <= MAX_CHUNK_CHARS) return [segment]
  const out: string[] = []
  let rest = segment
  while (rest.length > MAX_CHUNK_CHARS) {
    const slice = rest.slice(0, MAX_CHUNK_CHARS)
    const cut = Math.max(slice.lastIndexOf('; '), slice.lastIndexOf(', '), slice.lastIndexOf(' '))
    const splitAt = cut > 80 ? cut + 1 : MAX_CHUNK_CHARS
    out.push(rest.slice(0, splitAt).trim())
    rest = rest.slice(splitAt).trim()
  }
  if (rest) out.push(rest)
  return out
}

/** Splits page text into natural spoken sentences for step-by-step TTS playback. */
export function splitSentences(text: string): string[] {
  const normalized = text.replace(/\r\n?/g, '\n').trim()
  if (!normalized) return []

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  const sentences: string[] = []
  for (const para of paragraphs) {
    const parts = para.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)/g)
    if (!parts) {
      sentences.push(...chunkLongSegment(para))
      continue
    }
    for (const raw of parts) {
      const clean = raw.trim()
      if (!clean) continue
      sentences.push(...chunkLongSegment(clean))
    }
  }
  return sentences
}
