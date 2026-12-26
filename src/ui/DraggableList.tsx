import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import './motion.css'
import s from './ui.module.css'

export interface DragHandleProps {
  onPointerDown: (e: ReactPointerEvent) => void
  isDragging: boolean
}

export interface DraggableListProps<T extends { id: string | number }> {
  items: T[]
  onReorder: (next: T[]) => void
  renderItem: (item: T, dragHandleProps: DragHandleProps) => ReactNode
  className?: string
}

interface DragState {
  startIndex: number
  targetIndex: number
  deltaY: number
  stride: number
}

interface DraggableRowProps<T extends { id: string | number }> {
  item: T
  index: number
  isDragging: boolean
  style?: CSSProperties
  onStartDrag: (index: number, e: ReactPointerEvent) => void
  renderItem: (item: T, dragHandleProps: DragHandleProps) => ReactNode
}

function DraggableRow<T extends { id: string | number }>({
  item,
  index,
  isDragging,
  style,
  onStartDrag,
  renderItem,
}: DraggableRowProps<T>) {
  const handlePointerDown = useCallback(
    (e: ReactPointerEvent) => onStartDrag(index, e),
    [index, onStartDrag],
  )

  return (
    <div
      className={isDragging ? `${s.dragItem} ${s.dragItemLifted}` : s.dragItem}
      style={style}
    >
      {renderItem(item, {
        onPointerDown: handlePointerDown,
        isDragging,
      })}
    </div>
  )
}

export function DraggableList<T extends { id: string | number }>({
  items,
  onReorder,
  renderItem,
  className,
}: DraggableListProps<T>) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const sessionRef = useRef<{
    startIndex: number
    startY: number
    midpoints: number[]
    stride: number
    targetIndex: number
  } | null>(null)
  const itemsRef = useRef(items)
  const onReorderRef = useRef(onReorder)

  useEffect(() => {
    itemsRef.current = items
    onReorderRef.current = onReorder
  }, [items, onReorder])

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const session = sessionRef.current
      if (!session) return
      const deltaY = e.clientY - session.startY
      const draggedCenter = session.midpoints[session.startIndex] + deltaY

      let nextIndex = session.startIndex
      if (deltaY > 0) {
        for (let i = session.startIndex + 1; i < session.midpoints.length; i++) {
          if (draggedCenter > session.midpoints[i]) nextIndex = i
        }
      } else if (deltaY < 0) {
        for (let i = session.startIndex - 1; i >= 0; i--) {
          if (draggedCenter < session.midpoints[i]) nextIndex = i
        }
      }

      session.targetIndex = nextIndex
      setDrag({
        startIndex: session.startIndex,
        targetIndex: nextIndex,
        deltaY,
        stride: session.stride,
      })
    }

    const onUp = () => {
      const session = sessionRef.current
      if (!session) return
      const { startIndex, targetIndex } = session
      sessionRef.current = null
      setDrag(null)

      if (targetIndex !== startIndex) {
        const next = [...itemsRef.current]
        const [moved] = next.splice(startIndex, 1)
        if (moved !== undefined) {
          next.splice(targetIndex, 0, moved)
          onReorderRef.current(next)
        }
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [])

  const startDrag = useCallback((index: number, e: ReactPointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.preventDefault()

    const listEl = listRef.current
    if (!listEl) return
    const children = Array.from(listEl.children) as HTMLElement[]
    const rects = children.map((el) => el.getBoundingClientRect())
    const activeRect = rects[index]
    if (!activeRect) return

    const midpoints = rects.map((r) => r.top + r.height / 2)

    let stride = activeRect.height + 8
    const nextRect = rects[index + 1]
    const prevRect = rects[index - 1]
    if (nextRect) {
      stride = nextRect.top - activeRect.top
    } else if (prevRect) {
      stride = activeRect.top - prevRect.top
    }

    sessionRef.current = {
      startIndex: index,
      startY: e.clientY,
      midpoints,
      stride,
      targetIndex: index,
    }

    setDrag({
      startIndex: index,
      targetIndex: index,
      deltaY: 0,
      stride,
    })
  }, [])

  return (
    <div ref={listRef} className={className ? `${s.dragList} ${className}` : s.dragList}>
      {items.map((item, idx) => {
        const isDragging = drag?.startIndex === idx
        let style: CSSProperties | undefined

        if (drag) {
          if (isDragging) {
            style = {
              transform: `translateY(${drag.deltaY}px) scale(1.025)`,
            }
          } else if (drag.startIndex < drag.targetIndex && idx > drag.startIndex && idx <= drag.targetIndex) {
            style = {
              transform: `translateY(${-drag.stride}px)`,
            }
          } else if (drag.startIndex > drag.targetIndex && idx >= drag.targetIndex && idx < drag.startIndex) {
            style = {
              transform: `translateY(${drag.stride}px)`,
            }
          }
        }

        return (
          <DraggableRow
            key={item.id}
            item={item}
            index={idx}
            isDragging={isDragging}
            style={style}
            onStartDrag={startDrag}
            renderItem={renderItem}
          />
        )
      })}
    </div>
  )
}
