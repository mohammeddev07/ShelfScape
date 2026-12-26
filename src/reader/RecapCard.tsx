import { ArrowRightIcon, BookmarkSimpleIcon, HighlighterIcon, XIcon } from '@phosphor-icons/react'
import type { Annotation, Book, Bookmark, Location } from '../db'
import f from './features.module.css'

export interface RecapCardProps {
  book: Book
  progress: number
  lastReadAt: number
  lastBookmark?: Bookmark
  lastHighlight?: Annotation
  onJump: (loc: Location) => void
  onDismiss: () => void
}

function formatRelativeTime(timestamp: number, now: number = Date.now()): string {
  const diffMs = Math.max(0, now - timestamp)
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export default function RecapCard({
  book,
  progress,
  lastReadAt,
  lastBookmark,
  lastHighlight,
  onJump,
  onDismiss,
}: RecapCardProps) {
  const pct = Math.max(0, Math.min(100, Math.round(progress * 100)))
  const relative = formatRelativeTime(lastReadAt)

  const bookmarkPreview =
    lastBookmark?.label?.trim() ||
    lastBookmark?.note?.trim() ||
    lastBookmark?.excerpt?.trim() ||
    'Saved spot'

  const highlightText = lastHighlight?.location.text?.trim() || lastHighlight?.note?.trim() || ''

  const handleJump = (loc: Location) => {
    onJump(loc)
    onDismiss()
  }

  return (
    <section className={f.recapCard} aria-label="Reading recap">
      <div className={f.recapTop}>
        <div className={f.recapKickerRow}>
          <span className={f.recapKicker}>Welcome back · Last read {relative}</span>
          <span className={f.recapPct}>{pct}%</span>
        </div>
        <button
          type="button"
          className={f.iconCloseBtn}
          onClick={onDismiss}
          aria-label="Dismiss recap"
        >
          <XIcon size={16} />
        </button>
      </div>

      <h3 className={f.recapHeading}>Previously in {book.title}</h3>

      {(lastBookmark || lastHighlight) && (
        <div className={f.recapItems}>
          {lastBookmark && (
            <button
              type="button"
              className={f.recapItemBtn}
              onClick={() => handleJump(lastBookmark.location)}
            >
              <BookmarkSimpleIcon
                size={16}
                weight="fill"
                className={f.recapItemIcon}
                aria-hidden="true"
              />
              <div className={f.recapItemBody}>
                <span className={f.recapItemMeta}>
                  Last bookmark · {lastBookmark.where}
                </span>
                <span className={f.recapItemText}>{bookmarkPreview}</span>
              </div>
            </button>
          )}

          {lastHighlight && (
            <button
              type="button"
              className={f.recapItemBtn}
              onClick={() => handleJump(lastHighlight.location)}
            >
              <HighlighterIcon
                size={16}
                weight="fill"
                className={f.recapItemIcon}
                aria-hidden="true"
              />
              <div className={f.recapItemBody}>
                <span className={f.recapItemMeta}>
                  Last highlight · {lastHighlight.where}
                </span>
                {highlightText && (
                  <span className={f.recapItemText}>“{highlightText}”</span>
                )}
              </div>
            </button>
          )}
        </div>
      )}

      <div className={f.recapFooter}>
        <button type="button" className={f.recapContinueBtn} onClick={onDismiss}>
          <span>Continue reading</span>
          <ArrowRightIcon size={15} weight="bold" aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}
