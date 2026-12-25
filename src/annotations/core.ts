import type { Annotation, Bookmark, BookmarkCategory, HighlightColor, Location } from '../db'

export const COLORS: Record<HighlightColor, { label: string; fill: string }> = {
  yellow: { label: 'Important', fill: '#f2c94c' },
  green: { label: 'Idea', fill: '#8fbf7a' },
  blue: { label: 'Question', fill: '#7fa7d9' },
  pink: { label: 'Quote', fill: '#e39ab0' },
}
export const COLOR_ORDER: HighlightColor[] = ['yellow', 'green', 'blue', 'pink']

export const BOOKMARK_CATEGORIES: readonly { id: BookmarkCategory; label: string }[] = [
  { id: 'page', label: 'Page' },
  { id: 'quote', label: 'Quote' },
  { id: 'revisit', label: 'Revisit' },
  { id: 'note', label: 'Note' },
]

export function categoryLabel(cat?: BookmarkCategory): string {
  return BOOKMARK_CATEGORIES.find((c) => c.id === cat)?.label ?? 'Page'
}

export function sortBookmarks<T extends Bookmark>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const sa = a.sortOrder ?? Number.MAX_SAFE_INTEGER
    const sb = b.sortOrder ?? Number.MAX_SAFE_INTEGER
    if (sa !== sb) return sa - sb
    return a.order - b.order || a.created - b.created
  })
}

/** Index of `quote` in `source`: the recorded `offset` if it still matches, else the nearest occurrence, else the first. -1 if absent. */
export function findQuote(source: string, quote: string, offset?: number): number {
  if (!quote) return -1
  if (offset !== undefined && source.startsWith(quote, offset)) return offset
  let best = -1
  for (let i = source.indexOf(quote); i !== -1; i = source.indexOf(quote, i + 1)) {
    if (offset === undefined) return i
    if (best === -1 || Math.abs(i - offset) < Math.abs(best - offset)) best = i
    else break // later hits are only farther away
  }
  return best
}

export const sortAnnotations = <T extends Annotation | Bookmark>(list: T[]): T[] =>
  [...list].sort((a, b) => a.order - b.order || a.created - b.created)

/** Same bookmarked spot: the same PDF page or EPUB position, and the same passage (or both none).
 *  A PDF passage also needs the same offset, since identical text can occur twice on one page; page bookmarks ignore it. */
export function sameSpot(a: Location, b: Location): boolean {
  const place = a.format === 'pdf' ? b.format === 'pdf' && a.page === b.page : b.format === 'epub' && a.cfi === b.cfi
  const offset = a.format !== 'pdf' || b.format !== 'pdf' || !a.text || a.offset === b.offset
  return place && (a.text ?? '') === (b.text ?? '') && offset
}

export function toMarkdown(book: { title: string; author: string }, list: Annotation[], exported: number, bookmarks: Bookmark[] = []): string {
  const lines = [`# ${book.title}`, `${book.author ? `_${book.author}_ · ` : ''}Exported ${new Date(exported).toLocaleDateString('en-CA')}`, '']
  const sorted = sortAnnotations(list)
  for (const color of COLOR_ORDER) {
    const items = sorted.filter(a => a.color === color)
    if (!items.length) continue
    lines.push(`## ${COLORS[color].label}`)
    for (const a of items) {
      for (const q of (a.location.text ?? '').split(/\r?\n/)) lines.push(`> ${q}`)
      lines.push('', `${a.where}${a.note ? ` · ${a.note.replace(/\r?\n/g, '\n  ')}` : ''}`, '')
    }
  }
  if (bookmarks.length) {
    lines.push('## Bookmarks')
    for (const b of sortAnnotations(bookmarks)) {
      const title = b.label ? `${b.label} (${b.where})` : b.where
      const detail = b.excerpt ? `: ${b.excerpt.replace(/\s+/g, ' ')}` : ''
      const note = b.note ? ` — ${b.note.replace(/\s+/g, ' ')}` : ''
      lines.push(`- ${title}${detail}${note}`)
    }
    lines.push('')
  }
  return lines.join('\n')
}
