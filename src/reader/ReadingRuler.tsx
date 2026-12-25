import { useCallback, useEffect, useRef, useState } from 'react'
import { DotsSixVerticalIcon, XIcon } from '@phosphor-icons/react'
import f from './features.module.css'

export interface ReadingRulerProps {
  active: boolean
  onClose?: () => void
}

const BAND_HEIGHT = 110
const KEY_NUDGE_PX = 28

export default function ReadingRuler({ active, onClose }: ReadingRulerProps) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const [centerY, setCenterY] = useState<number | null>(null)
  const draggingRef = useRef(false)
  const rafRef = useRef(0)

  const clampY = useCallback((rawY: number) => {
    const height = overlayRef.current?.clientHeight ?? 0
    if (height <= BAND_HEIGHT) return height / 2
    const half = BAND_HEIGHT / 2
    return Math.max(half, Math.min(height - half, rawY))
  }, [])

  const updateFromClientY = useCallback(
    (clientY: number) => {
      const rect = overlayRef.current?.getBoundingClientRect()
      if (!rect) return
      const next = clampY(clientY - rect.top)
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = window.requestAnimationFrame(() => {
        setCenterY(next)
      })
    },
    [clampY],
  )

  useEffect(() => {
    if (!active) return
    const overlay = overlayRef.current
    const stage = overlay?.parentElement
    if (!overlay || !stage) return

    // Initialize near upper-middle of the reading stage
    if (centerY === null) {
      setCenterY(clampY(overlay.clientHeight * 0.42))
    }

    const onPointerMove = (e: PointerEvent) => {
      if (draggingRef.current) return
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
        updateFromClientY(e.clientY)
      }
    }

    const onTouchMove = (e: TouchEvent) => {
      if (draggingRef.current) return
      const touch = e.touches[0]
      if (touch) updateFromClientY(touch.clientY)
    }

    stage.addEventListener('pointermove', onPointerMove, { passive: true })
    stage.addEventListener('touchmove', onTouchMove, { passive: true })
    return () => {
      stage.removeEventListener('pointermove', onPointerMove)
      stage.removeEventListener('touchmove', onTouchMove)
      window.cancelAnimationFrame(rafRef.current)
    }
  }, [active, centerY, clampY, updateFromClientY])

  if (!active) return null

  const currentCenter = centerY ?? 220
  const bandTop = Math.max(0, currentCenter - BAND_HEIGHT / 2)
  const bandBottomTop = bandTop + BAND_HEIGHT

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    draggingRef.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    updateFromClientY(e.clientY)
  }

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    updateFromClientY(e.clientY)
  }

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    draggingRef.current = false
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCenterY((prev) => clampY((prev ?? 220) - KEY_NUDGE_PX))
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCenterY((prev) => clampY((prev ?? 220) + KEY_NUDGE_PX))
    } else if (e.key === 'Escape' && onClose) {
      e.preventDefault()
      onClose()
    }
  }

  return (
    <div ref={overlayRef} className={f.rulerOverlay} aria-hidden={!onClose}>
      <div className={f.rulerVeil} style={{ top: 0, height: `${bandTop}px` }} />

      <div className={f.rulerBand} style={{ top: `${bandTop}px`, height: `${BAND_HEIGHT}px` }}>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Reading ruler position"
          aria-orientation="vertical"
          aria-valuenow={Math.round(currentCenter)}
          className={f.rulerHandle}
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          onKeyDown={handleKeyDown}
          title="Drag or use Up/Down arrows to move reading ruler"
        >
          <DotsSixVerticalIcon size={16} aria-hidden="true" />
          {onClose && (
            <button
              type="button"
              className={f.rulerCloseBtn}
              onClick={onClose}
              aria-label="Hide reading ruler"
              title="Hide reading ruler"
            >
              <XIcon size={13} />
            </button>
          )}
        </div>
      </div>

      <div className={f.rulerVeil} style={{ top: `${bandBottomTop}px`, bottom: 0 }} />
    </div>
  )
}
