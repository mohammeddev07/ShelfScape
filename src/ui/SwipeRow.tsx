import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { Trash } from '@phosphor-icons/react'
import './motion.css'
import s from './ui.module.css'

export interface DeleteCollapseProps {
  collapsing: boolean
  onCollapsed?: () => void
  children: ReactNode
  className?: string
}

export function DeleteCollapse({
  collapsing,
  onCollapsed,
  children,
  className,
}: DeleteCollapseProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const doneRef = useRef(onCollapsed)

  useEffect(() => {
    doneRef.current = onCollapsed
  }, [onCollapsed])

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return

    if (!collapsing) {
      el.style.height = ''
      el.style.opacity = ''
      el.style.marginTop = ''
      el.style.marginBottom = ''
      return
    }

    const natural = el.getBoundingClientRect().height
    el.style.height = `${natural}px`
    el.style.opacity = '1'

    const raf = window.requestAnimationFrame(() => {
      el.style.height = '0px'
      el.style.opacity = '0'
      el.style.marginTop = '0px'
      el.style.marginBottom = '0px'
    })
    return () => window.cancelAnimationFrame(raf)
  }, [collapsing])

  useEffect(() => {
    if (!collapsing) return
    const reduced =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const id = window.setTimeout(() => doneRef.current?.(), reduced ? 0 : 265)
    return () => window.clearTimeout(id)
  }, [collapsing])

  const merged = [s.deleteCollapse, collapsing ? s.deleteCollapseFolding : '', className]
    .filter(Boolean)
    .join(' ')

  return (
    <div ref={wrapRef} className={merged}>
      <div className={s.deleteCollapseInner}>{children}</div>
    </div>
  )
}

export interface SwipeRowProps {
  children: ReactNode
  onDelete?: () => Promise<void> | void
  onSecondary?: () => void
  secondaryLabel?: string
  deleteLabel?: string
  className?: string
}

const OPEN_OFFSET = 88
const DELETE_THRESHOLD = 112

export function SwipeRow({
  children,
  onDelete,
  onSecondary,
  secondaryLabel = 'Action',
  deleteLabel = 'Delete',
  className,
}: SwipeRowProps) {
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [collapsing, setCollapsing] = useState(false)
  const outerRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    baseOffset: number
    locked: 'none' | 'x' | 'y'
  } | null>(null)

  const triggerDelete = () => {
    if (!onDelete || collapsing) return
    setCollapsing(true)
  }

  const handleCollapsed = () => {
    void onDelete?.()
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (collapsing) return
    if (e.button !== 0 && e.pointerType === 'mouse') return
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffset: offset,
      locked: 'none',
    }
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY

    if (d.locked === 'none') {
      if (Math.hypot(dx, dy) < 8) return
      if (Math.abs(dx) > Math.abs(dy)) {
        d.locked = 'x'
        setDragging(true)
        e.currentTarget.setPointerCapture(e.pointerId)
      } else {
        d.locked = 'y'
        return
      }
    }

    if (d.locked !== 'x') return

    let next = d.baseOffset + dx
    if (!onDelete && next < 0) next = 0
    if (!onSecondary && next > 0) next = 0

    const maxSwipe = Math.max(150, (outerRef.current?.clientWidth ?? 320) * 0.55)
    next = Math.max(-maxSwipe, Math.min(maxSwipe * 0.6, next))
    setOffset(next)
  }

  const finishSwipe = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    const wasLockedX = d.locked === 'x'
    dragRef.current = null
    setDragging(false)

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    if (!wasLockedX) return

    const rowWidth = outerRef.current?.clientWidth ?? 320
    const deleteGate = Math.max(DELETE_THRESHOLD, rowWidth * 0.36)

    if (onDelete && offset <= -deleteGate) {
      setOffset(-rowWidth)
      triggerDelete()
      return
    }

    if (onDelete && offset <= -48) {
      setOffset(-OPEN_OFFSET)
      return
    }

    if (onSecondary && offset >= 68) {
      setOffset(0)
      onSecondary()
      return
    }

    setOffset(0)
  }

  const rightWidth = Math.max(0, -offset)
  const leftWidth = Math.max(0, offset)
  const iconScale = Math.min(1.22, 0.85 + (rightWidth / DELETE_THRESHOLD) * 0.35)

  return (
    <DeleteCollapse collapsing={collapsing} onCollapsed={handleCollapsed} className={className}>
      <div ref={outerRef} className={s.swipeOuter}>
        {onDelete && rightWidth > 0 && (
          <div className={s.swipeActionRight} style={{ width: `${rightWidth}px` }}>
            <button
              type="button"
              className={s.swipeActionBtn}
              aria-label={deleteLabel}
              onClick={triggerDelete}
            >
              <Trash
                size={18}
                weight="bold"
                aria-hidden="true"
                style={{ transform: `scale(${iconScale.toFixed(2)})` }}
              />
              {rightWidth >= 72 && <span>{deleteLabel}</span>}
            </button>
          </div>
        )}
        {onSecondary && leftWidth > 0 && (
          <div className={s.swipeActionLeft} style={{ width: `${leftWidth}px` }}>
            <button
              type="button"
              className={s.swipeActionBtn}
              onClick={() => {
                setOffset(0)
                onSecondary()
              }}
            >
              <span>{secondaryLabel}</span>
            </button>
          </div>
        )}
        <div
          className={dragging ? s.swipeContent : `${s.swipeContent} ${s.swipeContentSpring}`}
          style={{ transform: `translateX(${offset}px)` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishSwipe}
          onPointerCancel={finishSwipe}
        >
          {children}
        </div>
      </div>
    </DeleteCollapse>
  )
}
