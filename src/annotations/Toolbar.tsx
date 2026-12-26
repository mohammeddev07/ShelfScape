import {
  BookmarkSimpleIcon,
  BookOpenTextIcon,
  NotePencilIcon,
  QuotesIcon,
} from '@phosphor-icons/react'
import type { HighlightColor } from '../db'
import { COLORS, COLOR_ORDER } from './core'
import styles from '../App.module.css'

// Above the selection; below it on touch, clear of the native selection callout, unless there is no room.
export default function Toolbar({
  rect,
  touch,
  onColor,
  onNote,
  onBookmark,
  onDefine,
  onCopyCitation,
}: {
  rect: DOMRect
  touch: boolean
  onColor: (c: HighlightColor) => void
  onNote: () => void
  onBookmark?: () => void
  onDefine?: () => void
  onCopyCitation?: () => void
}) {
  const below = touch ? rect.bottom + 130 < innerHeight : rect.top < 130 // 130: header or footer plus the toolbar
  const pad = Math.min(210, innerWidth / 2)
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    e.preventDefault()
    buttons[(i + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
  }
  return (
    <div
      role="toolbar"
      aria-label="Highlight"
      className={styles.toolbar}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => e.preventDefault()}
      style={{
        left: Math.min(innerWidth - pad, Math.max(pad, rect.left + rect.width / 2)),
        top: below ? Math.min(innerHeight - 124, rect.bottom + 10) : Math.max(120, rect.top - 10),
        transform: `translate(-50%,${below ? 0 : '-100%'})`,
        maxWidth: 'calc(100vw - 16px)',
        flexWrap: 'wrap',
        justifyContent: 'center',
      }}
    >
      {COLOR_ORDER.map((c) => (
        <button
          key={c}
          aria-label={'Highlight ' + c + ', ' + COLORS[c].label}
          title={COLORS[c].label}
          onClick={() => onColor(c)}
        >
          <i style={{ background: COLORS[c].fill }} />
        </button>
      ))}
      {onBookmark && (
        <button
          className={styles.ghost}
          aria-label="Bookmark passage"
          title="Bookmark passage"
          onClick={onBookmark}
        >
          <BookmarkSimpleIcon size={18} aria-hidden="true" />
          Bookmark
        </button>
      )}
      <button className={styles.ghost} onClick={onNote}>
        <NotePencilIcon size={18} aria-hidden="true" />
        Add note
      </button>
      {onDefine && (
        <button
          className={styles.ghost}
          aria-label="Define word"
          title="Define word"
          onClick={onDefine}
        >
          <BookOpenTextIcon size={18} aria-hidden="true" />
          Define
        </button>
      )}
      {onCopyCitation && (
        <button
          className={styles.ghost}
          aria-label="Copy quote with citation"
          title="Copy quote with citation"
          onClick={onCopyCitation}
        >
          <QuotesIcon size={18} aria-hidden="true" />
          Cite
        </button>
      )}
    </div>
  )
}
