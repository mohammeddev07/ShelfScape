import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import './motion.css'
import s from './ui.module.css'

export interface OriginMenuProps {
  open: boolean
  anchorRef: RefObject<HTMLElement | null>
  onClose: () => void
  label: string
  children: ReactNode
  className?: string
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export function OriginMenu({
  open,
  anchorRef,
  onClose,
  label,
  children,
  className,
}: OriginMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [origin, setOrigin] = useState('top right')

  useLayoutEffect(() => {
    if (!open) return
    const anchor = anchorRef.current
    const menu = menuRef.current
    if (!anchor || !menu) return

    const aRect = anchor.getBoundingClientRect()
    const mRect = menu.getBoundingClientRect()
    if (mRect.width === 0 || mRect.height === 0) return

    const ax = aRect.left + aRect.width / 2
    const ay = aRect.top + aRect.height / 2
    const ox = clamp(ax - mRect.left, 0, mRect.width)
    const oy = clamp(ay - mRect.top, 0, mRect.height)
    setOrigin(`${Math.round(ox)}px ${Math.round(oy)}px`)
  }, [open, anchorRef])

  useEffect(() => {
    if (!open) return

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (menuRef.current?.contains(target)) return
      if (anchorRef.current?.contains(target)) return
      onClose()
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
        anchorRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, anchorRef, onClose])

  const merged = [s.originMenu, open ? s.originMenuOpen : '', className].filter(Boolean).join(' ')

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      aria-hidden={!open}
      inert={!open}
      className={merged}
      style={{ transformOrigin: origin }}
    >
      {children}
    </div>
  )
}
