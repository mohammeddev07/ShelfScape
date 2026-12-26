import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react'
import type { Location } from '../db'
import f from './features.module.css'

export interface SearchResult {
  id: string
  where: string
  excerpt: string
  match: string
  location: Location
}

export interface SearchPanelProps {
  open: boolean
  onSearch: (query: string, signal: AbortSignal) => Promise<SearchResult[]>
  onJump: (location: Location) => void
  onClose: () => void
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function renderHighlightedExcerpt(excerpt: string, match: string): ReactNode {
  const needle = match.trim()
  if (!needle) return excerpt
  const pattern = new RegExp(`(${escapeRegExp(needle)})`, 'gi')
  const parts = excerpt.split(pattern)
  if (parts.length === 1) return excerpt
  return parts.map((part, i) =>
    part.toLowerCase() === needle.toLowerCase() ? (
      <mark key={i} className={f.searchMark}>
        {part}
      </mark>
    ) : (
      part
    ),
  )
}

export default function SearchPanel({ open, onSearch, onJump, onClose }: SearchPanelProps) {
  const [query, setQuery] = useState('')
  const [searchState, setSearchState] = useState<{
    settledQuery: string
    results: SearchResult[]
  }>({ settledQuery: '', results: [] })
  const inputRef = useRef<HTMLInputElement>(null)
  const onSearchRef = useRef(onSearch)

  useEffect(() => {
    onSearchRef.current = onSearch
  }, [onSearch])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 30)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  const trimmed = query.trim()

  useEffect(() => {
    if (!open || !trimmed) return

    const controller = new AbortController()
    const debounce = window.setTimeout(() => {
      onSearchRef
        .current(trimmed, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) {
            setSearchState({ settledQuery: trimmed, results: items })
          }
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return
          if (!controller.signal.aborted) {
            setSearchState({ settledQuery: trimmed, results: [] })
          }
        })
    }, 250)

    return () => {
      window.clearTimeout(debounce)
      controller.abort()
    }
  }, [open, trimmed])

  if (!open) return null

  const searching = Boolean(trimmed) && searchState.settledQuery !== trimmed
  const hasSearched = Boolean(trimmed) && searchState.settledQuery === trimmed
  const results = hasSearched ? searchState.results : []

  const handleSelect = (item: SearchResult) => {
    onJump(item.location)
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches) {
      onClose()
    }
  }

  const countLabel = searching
    ? 'Searching…'
    : hasSearched
      ? results.length === 1
        ? '1 match'
        : `${results.length} matches`
      : ''

  return (
    <>
      <div className={f.searchScrim} onClick={onClose} aria-hidden="true" />
      <aside className={f.searchPanel} role="dialog" aria-label="Search in book">
        <div className={f.searchHeader}>
          <h2 className={f.searchTitle}>Search book</h2>
          <button
            type="button"
            className={f.iconCloseBtn}
            onClick={onClose}
            aria-label="Close search"
          >
            <XIcon size={18} />
          </button>
        </div>

        <div className={f.searchInputRow}>
          <div className={f.searchField}>
            <MagnifyingGlassIcon size={18} className={f.searchIcon} aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              className={f.searchInput}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find words or phrases…"
              aria-label="Search query"
            />
            {query && (
              <button
                type="button"
                className={f.iconCloseBtn}
                onClick={() => {
                  setQuery('')
                  inputRef.current?.focus()
                }}
                aria-label="Clear search"
              >
                <XIcon size={15} />
              </button>
            )}
          </div>
          <div className={f.searchMeta} aria-live="polite">
            <span>{countLabel}</span>
          </div>
        </div>

        <div className={f.searchList}>
          {searching ? (
            <>
              {[0, 1, 2].map((i) => (
                <div key={i} className={f.searchSkeletonCard} aria-hidden="true">
                  <div className={f.shimmerLine} style={{ width: '32%' }} />
                  <div className={f.shimmerLine} style={{ width: '94%' }} />
                  <div className={f.shimmerLine} style={{ width: '76%' }} />
                </div>
              ))}
            </>
          ) : !trimmed ? (
            <p className={f.searchEmpty}>Type a word or phrase to search across this book.</p>
          ) : hasSearched && results.length === 0 ? (
            <p className={f.searchEmpty}>No matches found for “{trimmed}”.</p>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                className={f.searchItem}
                onClick={() => handleSelect(item)}
              >
                <span className={f.searchWhere}>{item.where}</span>
                <span className={f.searchExcerpt}>
                  {renderHighlightedExcerpt(item.excerpt, item.match || trimmed)}
                </span>
              </button>
            ))
          )}
        </div>
      </aside>
    </>
  )
}
