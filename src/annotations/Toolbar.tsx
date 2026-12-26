import {
  BookmarkSimpleIcon,
  BookOpenTextIcon,
  NotePencilIcon,
  QuotesIcon,
} from '@phosphor-icons/react'
import type { HighlightColor } from '../db'
import { COLORS, COLOR_ORDER } from './core'
import styles from '../App.module.css'

// Desktop: floats above (or below) the selection.
// Touch (iOS/Android): docks to the opposite viewport edge (bottom by default, top if the
// selection is near the bottom) so the OS Copy/Paste callout and drag handles never cover it.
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
  const below = rect.top < 130 // 130: header plus the toolbar
  const pad = Math.min(210, innerWidth / 2)
  const dockTop = touch && rect.bottom >= innerHeight * 0.72
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    e.preventDefault()
    buttons[(i + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
  }
  const positionStyle: React.CSSProperties = touch
    ? {
        left: '50%',
        ...(dockTop
          ? { top: 'calc(env(safe-area-inset-top) + 60px)' }
          : { bottom: 'calc(env(safe-area-inset-bottom) + 74px)' }),
        transform: 'translateX(-50%)',
      }
    : {
        left: Math.min(innerWidth - pad, Math.max(pad, rect.left + rect.width / 2)),
        top: below ? Math.min(innerHeight - 124, rect.bottom + 10) : Math.max(120, rect.top - 10),
        transform: `translate(-50%,${below ? 0 : '-100%'})`,
        maxWidth: 'calc(100vw - 16px)',
        flexWrap: 'wrap',
        justifyContent: 'center',
      }
  return (
    <div
      role="toolbar"
      aria-label="Highlight"
      className={touch ? `${styles.toolbar} ${styles.toolbarTouch}` : styles.toolbar}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => e.preventDefault()}
      style={positionStyle}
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
