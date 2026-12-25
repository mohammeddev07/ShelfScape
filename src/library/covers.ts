import { db, type Book } from '../db.ts'

const OPEN_LIBRARY_SEARCH = 'https://openlibrary.org/search.json'
const OPEN_LIBRARY_COVERS = 'https://covers.openlibrary.org/b/id'

interface OpenLibraryDoc {
  cover_i?: number
  title?: string
  author_name?: string[]
}

interface OpenLibrarySearchResponse {
  docs?: OpenLibraryDoc[]
}

const inFlight = new Map<number, Promise<Blob | null>>()
const missed = new Set<number>()
const colorCache = new Map<number, string>()

/**
 * Pure helper: computes a rich, book-cloth-friendly dominant hex color from an RGBA pixel buffer.
 * Favors colorful/mid-tone cover pigments over plain white borders or pure black text.
 */
export function dominantColorFromRgba(rgba: Uint8ClampedArray): string | null {
  let rSum = 0
  let gSum = 0
  let bSum = 0
  let weightSum = 0

  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3]
    if (a < 180) continue
    const r = rgba[i]
    const g = rgba[i + 1]
    const b = rgba[i + 2]
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    // Skip blown-out white paper borders and near-black ink text
    if (lum > 0.9 || lum < 0.06) continue
    const sat = max === 0 ? 0 : (max - min) / max
    // Weight toward saturated mid-tones so the spine reflects the cover's true signature hue
    const midWeight = 1 - Math.abs(lum - 0.42)
    const weight = (0.25 + sat * 2.4) * Math.max(0.2, midWeight)
    rSum += r * weight
    gSum += g * weight
    bSum += b * weight
    weightSum += weight
  }

  if (weightSum <= 0) return null
  const r = Math.round(Math.min(255, Math.max(0, rSum / weightSum)))
  const g = Math.round(Math.min(255, Math.max(0, gSum / weightSum)))
  const b = Math.round(Math.min(255, Math.max(0, bSum / weightSum)))
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
}

/** Extracts and caches the dominant cover color from a loaded HTMLImageElement. */
export function extractCoverColor(bookId: number, image: HTMLImageElement): string | null {
  const cached = colorCache.get(bookId)
  if (cached) return cached
  try {
    const w = 24
    const h = 32
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(image, 0, 0, w, h)
    const { data } = ctx.getImageData(0, 0, w, h)
    const hex = dominantColorFromRgba(data)
    if (hex) colorCache.set(bookId, hex)
    return hex
  } catch {
    return null
  }
}

export function getCachedCoverColor(bookId: number): string | undefined {
  return colorCache.get(bookId)
}

/** Builds the Open Library search URL for a book's title and optional author. */
export function buildCoverSearchUrl(title: string, author?: string): string {
  const params = new URLSearchParams({
    title: title.trim(),
    limit: '5',
    fields: 'cover_i,title,author_name',
  })
  const cleanAuthor = author?.trim()
  if (cleanAuthor) params.set('author', cleanAuthor)
  return `${OPEN_LIBRARY_SEARCH}?${params.toString()}`
}

/** Builds a high-resolution Open Library cover image URL (`default=false` returns 404 instead of a 1x1 blank GIF). */
export function coverImageUrl(coverId: number, size: 'M' | 'L' = 'L'): string {
  return `${OPEN_LIBRARY_COVERS}/${coverId}-${size}.jpg?default=false`
}

/** Selects the best cover ID from Open Library search results. */
export function pickBestCoverId(docs: OpenLibraryDoc[] | undefined): number | null {
  if (!docs?.length) return null
  for (const doc of docs) {
    if (typeof doc.cover_i === 'number' && Number.isFinite(doc.cover_i) && doc.cover_i > 0) {
      return doc.cover_i
    }
  }
  return null
}

/** Returns the local static cover URL if this is a bundled sample EPUB. */
export function localSampleCoverUrl(book: Book): string | undefined {
  if (book.sample && book.format === 'epub') {
    return book.sample.replace('/samples/', '/art/').replace('.epub', '.jpg')
  }
  return undefined
}

/**
 * Resolves a book's cover from IndexedDB (`db.art`) or fetches the real published cover
 * from Open Library and caches it locally in `db.art` for offline reuse.
 */
export async function fetchAndCacheCover(book: Book, signal?: AbortSignal): Promise<Blob | null> {
  if (signal?.aborted) return null

  try {
    const existing = await db.art.get(book.id)
    if (existing?.blob) return existing.blob
  } catch {
    // Continue to network lookup if IndexedDB read fails
  }

  if (missed.has(book.id) || !book.title.trim()) return null

  const pending = inFlight.get(book.id)
  if (pending) return pending

  const task = (async (): Promise<Blob | null> => {
    try {
      // Try title + author first; if no cover found and author was provided, fall back to title-only.
      const queries = book.author?.trim()
        ? [buildCoverSearchUrl(book.title, book.author), buildCoverSearchUrl(book.title)]
        : [buildCoverSearchUrl(book.title)]

      let coverId: number | null = null
      for (const url of queries) {
        if (signal?.aborted) return null
        const res = await fetch(url, { signal })
        if (!res.ok) continue
        const data = (await res.json()) as OpenLibrarySearchResponse
        coverId = pickBestCoverId(data.docs)
        if (coverId !== null) break
      }

      if (coverId === null) {
        missed.add(book.id)
        return null
      }

      if (signal?.aborted) return null
      const imgRes = await fetch(coverImageUrl(coverId, 'L'), { signal })
      if (!imgRes.ok) {
        missed.add(book.id)
        return null
      }

      const blob = await imgRes.blob()
      if (!blob.size || !blob.type.startsWith('image/')) {
        missed.add(book.id)
        return null
      }

      // Cache in IndexedDB for offline access (works for both imported and negative-id sample books).
      try {
        await db.art.put({ id: book.id, blob })
      } catch {
        // Storage quota full: still return the fetched cover for this session
      }
      return blob
    } catch {
      return null
    } finally {
      inFlight.delete(book.id)
    }
  })()

  inFlight.set(book.id, task)
  return task
}
