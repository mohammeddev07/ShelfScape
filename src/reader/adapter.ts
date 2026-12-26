import type { HighlightColor, Location } from '../db'

export type Paint = { key: string; location: Location; style: HighlightColor | 'bookmark' | 'resume' }
export type ReaderFont = 'serif' | 'sans' | 'mono'
export type ReaderSpacing = 'compact' | 'comfortable' | 'relaxed'
export type PaperTheme = 'auto' | 'paper' | 'sepia' | 'sage' | 'night' | 'contrast'
export type MarginWidth = 'narrow' | 'balanced' | 'wide'
export interface ReaderTypography { font: ReaderFont; spacing: ReaderSpacing }
export interface ReaderLayout { margin: MarginWidth; spread: boolean; autoCropPdf: boolean }
export interface SearchHit { id: string; where: string; excerpt: string; match: string; location: Location }
export interface FootnotePopup { label: string; text: string; rect: DOMRect }
export interface SwipeFeedback { active: boolean; dx: number; progress: number; direction: -1 | 0 | 1; blocked: boolean }
export interface ReaderStatus {
  label: string; first: boolean; last: boolean; contents: { title: string; target: string }[]
  progress: number; where: string   // progress 0..1; where: "Page N" or the current chapter title
}
export interface ReaderInput {
  element: HTMLDivElement; file: Blob; saved?: Location; locations?: string; signal: AbortSignal
  change: (location: Location, status: ReaderStatus) => void
  select: (active: boolean) => void   // a non-collapsed selection appeared or cleared
  activate: (key: string) => void     // a painted mark was clicked
  error: (e: unknown) => void
  onSwipe?: (feedback: SwipeFeedback) => void
  onTapCenter?: () => void
  onFootnote?: (note: FootnotePopup) => void
}
export interface ReaderAdapter {
  step: (n: number) => Promise<void>
  resizeText: (n: number) => Promise<void>
  jump: (location: Location | string) => Promise<void>
  jumpFraction?: (fraction: number) => Promise<void>
  setTypography?: (prefs: ReaderTypography) => void
  setPaperTheme?: (theme: PaperTheme, resolvedAppTheme: 'light' | 'dark') => void
  setLayout?: (layout: ReaderLayout) => void
  search?: (query: string, signal?: AbortSignal) => Promise<SearchHit[]>
  getVisibleText?: () => string
  location: (selected?: boolean) => Location | undefined
  measure: (signal: AbortSignal) => Promise<{ words: number; locations?: string }>
  paint: (marks: Paint[]) => void                  // replaces the painted set
  selectionRect: () => DOMRect | undefined         // viewport coordinates
  theme: (mode: 'light' | 'dark') => void
  visible: (location: Location) => boolean        // that spot is on the page now shown
  excerpt: () => string                            // opening words of the page now shown, for bookmark lists
}

export function resolvePaperTheme(paper: PaperTheme, appTheme: 'light' | 'dark'): Exclude<PaperTheme, 'auto'> {
  if (paper === 'auto') return appTheme === 'dark' ? 'night' : 'paper'
  return paper
}

export function extractSnippetAt(normalizedText: string, index: number, matchLength: number, maxLength = 110): string {
  const limit = Math.max(12, maxLength)
  if (normalizedText.length <= limit) return normalizedText
  if (index < 0) return normalizedText.slice(0, limit - 1).trimEnd() + '…'

  const safeMatchLen = Math.max(0, Math.min(matchLength, normalizedText.length - index))
  if (safeMatchLen >= limit) {
    const end = Math.min(normalizedText.length, index + limit)
    return (index > 0 ? '…' : '') + normalizedText.slice(index, end).trim() + (end < normalizedText.length ? '…' : '')
  }

  const remaining = limit - safeMatchLen
  const before = Math.floor(remaining * 0.45)
  let start = Math.max(0, index - before)
  let end = Math.min(normalizedText.length, start + limit)
  if (end === normalizedText.length) start = Math.max(0, end - limit)

  if (start > 0) {
    const nextSpace = normalizedText.indexOf(' ', start)
    if (nextSpace !== -1 && nextSpace < index && nextSpace - start <= 16) start = nextSpace + 1
  }
  if (end < normalizedText.length) {
    const prevSpace = normalizedText.lastIndexOf(' ', end)
    if (prevSpace >= index + safeMatchLen && end - prevSpace <= 16) end = prevSpace
  }

  const slice = normalizedText.slice(start, end).trim()
  return (start > 0 ? '…' : '') + slice + (end < normalizedText.length ? '…' : '')
}

export function extractSnippet(text: string, query: string, maxLength = 110): string {
  const cleanText = text.replace(/\s+/g, ' ').trim()
  if (!cleanText) return ''
  const cleanQuery = query.replace(/\s+/g, ' ').trim()
  if (!cleanQuery) return extractSnippetAt(cleanText, -1, 0, maxLength)
  const idx = cleanText.toLowerCase().indexOf(cleanQuery.toLowerCase())
  return extractSnippetAt(cleanText, idx, cleanQuery.length, maxLength)
}

export function findTextMatches(
  text: string,
  query: string,
  limit = 80,
  maxLength = 110,
): { index: number; match: string; excerpt: string }[] {
  const cleanText = text.replace(/\s+/g, ' ').trim()
  const cleanQuery = query.replace(/\s+/g, ' ').trim()
  if (!cleanText || cleanQuery.length < 2 || limit <= 0) return []

  const lowerText = cleanText.toLowerCase()
  const lowerQuery = cleanQuery.toLowerCase()
  const matches: { index: number; match: string; excerpt: string }[] = []
  let from = 0

  while (matches.length < limit) {
    const idx = lowerText.indexOf(lowerQuery, from)
    if (idx === -1) break
    matches.push({
      index: idx,
      match: cleanText.slice(idx, idx + cleanQuery.length),
      excerpt: extractSnippetAt(cleanText, idx, cleanQuery.length, maxLength),
    })
    from = idx + Math.max(1, cleanQuery.length)
  }

  return matches
}

const FOOTNOTE_LABEL_RE = /^(?:\[\d+\]|\(\d+\)|\d{1,3}|[*†‡§¶]+)$/

export function isFootnoteTrigger(info: {
  epubType?: string | null
  role?: string | null
  inSup?: boolean
  text: string
}): boolean {
  if (info.epubType && /\bnoteref\b/i.test(info.epubType)) return true
  if (info.role === 'doc-noteref') return true
  if (info.inSup) return true
  return FOOTNOTE_LABEL_RE.test(info.text.trim())
}

export interface MarginCrop { left: number; right: number; top: number; bottom: number }

export function computeWhiteMargins(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  maxFraction = 0.14,
  padFraction = 0.015,
): MarginCrop {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return { left: 0, right: 0, top: 0, bottom: 0 }
  }
  const stepX = Math.max(1, Math.floor(width / 200))
  const stepY = Math.max(1, Math.floor(height / 260))
  const isInk = (x: number, y: number) => {
    const i = (y * width + x) * 4
    const a = rgba[i + 3]
    if (a < 16) return false
    return rgba[i] < 245 || rgba[i + 1] < 245 || rgba[i + 2] < 245
  }

  let minX = width, maxX = -1, minY = height, maxY = -1
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      if (isInk(x, y)) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < minX || maxY < minY) return { left: 0, right: 0, top: 0, bottom: 0 }

  const clamp = (raw: number) => Math.max(0, Math.min(maxFraction, raw - padFraction))
  return {
    left: clamp(minX / width),
    right: clamp((width - 1 - maxX) / width),
    top: clamp(minY / height),
    bottom: clamp((height - 1 - maxY) / height),
  }
}
