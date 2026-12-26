import { useEffect, useMemo, useRef, useState } from 'react'
import { CopyIcon, WifiSlashIcon, XIcon } from '@phosphor-icons/react'
import { CheckmarkDraw } from '../ui'
import { copyText } from '../storage'
import { extractLookupWord, lookupWord, type DefinitionResult } from './dictionary'
import { formatCitation } from './pace'
import f from './features.module.css'

export interface DefinePopoverProps {
  text: string
  rect?: DOMRect
  book: { title: string; author?: string }
  where?: string
  onClose: () => void
}

const POPOVER_WIDTH = 340
const POPOVER_EST_HEIGHT = 230
const VIEWPORT_MARGIN = 12

export default function DefinePopover({
  text,
  rect,
  book,
  where,
  onClose,
}: DefinePopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null)
  const [lookup, setLookup] = useState<{ forText: string; result: DefinitionResult } | null>(null)
  const [copied, setCopied] = useState(false)
  const copyTimer = useRef(0)

  const initialWord = useMemo(() => extractLookupWord(text), [text])
  const loading = lookup?.forText !== text
  const result = lookup?.forText === text ? lookup.result : null

  useEffect(() => {
    const controller = new AbortController()
    lookupWord(text, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setLookup({ forText: text, result: res })
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (!controller.signal.aborted) {
          setLookup({
            forText: text,
            result: {
              word: initialWord || text.trim().slice(0, 32),
              definition: 'Could not load definition right now.',
              offline: true,
            },
          })
        }
      })
    return () => controller.abort()
  }, [text, initialWord])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    const onPointerDown = (e: PointerEvent) => {
      const node = popoverRef.current
      if (node && !node.contains(e.target as Node)) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [onClose])

  useEffect(() => () => window.clearTimeout(copyTimer.current), [])

  const positionStyle = useMemo<React.CSSProperties>(() => {
    if (typeof window === 'undefined') return { top: 72, left: 16 }
    const vw = window.innerWidth
    const vh = window.innerHeight
    const width = Math.min(POPOVER_WIDTH, vw - VIEWPORT_MARGIN * 2)

    if (!rect) {
      return {
        top: Math.max(VIEWPORT_MARGIN, Math.min(84, vh - POPOVER_EST_HEIGHT - VIEWPORT_MARGIN)),
        left: Math.max(VIEWPORT_MARGIN, (vw - width) / 2),
      }
    }

    const centerX = rect.left + rect.width / 2
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(vw - width - VIEWPORT_MARGIN, centerX - width / 2),
    )

    const spaceBelow = vh - rect.bottom
    const placeAbove = spaceBelow < POPOVER_EST_HEIGHT && rect.top > POPOVER_EST_HEIGHT
    const top = placeAbove
      ? Math.max(VIEWPORT_MARGIN, rect.top - POPOVER_EST_HEIGHT - 10)
      : Math.min(vh - POPOVER_EST_HEIGHT - VIEWPORT_MARGIN, rect.bottom + 10)

    return { top: Math.max(VIEWPORT_MARGIN, top), left }
  }, [rect])

  const handleCopyCitation = async () => {
    const citation = formatCitation(text, book, where)
    if (await copyText(citation)) {
      setCopied(true)
      window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800)
    }
  }

  const displayWord = result?.word || initialWord || 'Selection'

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Definition of ${displayWord}`}
      className={f.definePopover}
      style={positionStyle}
    >
      <div className={f.defineHeader}>
        <div className={f.defineWordGroup}>
          <span className={f.defineWord}>{displayWord}</span>
          {result?.phonetic && <span className={f.definePhonetic}>{result.phonetic}</span>}
          {result?.partOfSpeech && <span className={f.definePos}>{result.partOfSpeech}</span>}
          {result?.offline && (
            <span className={f.defineOffline}>
              <WifiSlashIcon size={12} weight="bold" aria-hidden="true" />
              Offline
            </span>
          )}
        </div>
        <button
          type="button"
          className={f.iconCloseBtn}
          onClick={onClose}
          aria-label="Close definition"
        >
          <XIcon size={16} />
        </button>
      </div>

      <div className={f.defineBody}>
        {loading ? (
          <>
            <div className={f.shimmerLine} style={{ width: '92%' }} />
            <div className={f.shimmerLine} style={{ width: '74%' }} />
            <div className={f.shimmerLine} style={{ width: '56%' }} />
          </>
        ) : (
          <>
            <p className={f.defineDef}>{result?.definition}</p>
            {result?.example && <p className={f.defineExample}>“{result.example}”</p>}
          </>
        )}
      </div>

      <div className={f.defineFooter}>
        <button
          type="button"
          className={copied ? `${f.copyCitationBtn} ${f.copyCitationBtnCopied}` : f.copyCitationBtn}
          onClick={handleCopyCitation}
        >
          {copied ? (
            <>
              <CheckmarkDraw size={16} />
              <span>Citation copied</span>
            </>
          ) : (
            <>
              <CopyIcon size={16} />
              <span>Copy quote with citation</span>
            </>
          )}
        </button>
      </div>
    </div>
  )
}
