import { useEffect, useRef } from 'react'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'
import './motion.css'
import s from './ui.module.css'

export interface VelocityTiltProps {
  children: ReactNode
  className?: string
  maxTilt?: number
  onTap?: () => void
  title?: string
  'aria-label'?: string
}

export function VelocityTilt({
  children,
  className,
  maxTilt = 28,
  onTap,
  title,
  'aria-label': ariaLabel,
}: VelocityTiltProps) {
  const elRef = useRef<HTMLDivElement>(null)
  const angleRef = useRef(0)
  const velRef = useRef(0)
  const draggingRef = useRef(false)
  const startRef = useRef({ x: 0, y: 0, lastX: 0, lastT: 0, moved: 0 })
  const rafRef = useRef<number | null>(null)

  const prefersReduced = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  const applyTransform = (deg: number) => {
    if (elRef.current) {
      elRef.current.style.transform = `rotateZ(${deg.toFixed(2)}deg)`
    }
  }

  const startDecay = () => {
    if (rafRef.current !== null) return
    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.min(32, Math.max(4, now - last)) / 1000
      last = now

      if (!draggingRef.current) {
        // Spring toward nearest 360deg rest orientation
        const target = Math.round(angleRef.current / 360) * 360
        const disp = angleRef.current - target
        const stiffness = 170
        const damping = 14
        const acc = -stiffness * disp - damping * velRef.current
        velRef.current += acc * dt
        angleRef.current += velRef.current * dt

        if (Math.abs(disp) < 0.15 && Math.abs(velRef.current) < 0.8) {
          angleRef.current = 0
          velRef.current = 0
          applyTransform(0)
          rafRef.current = null
          return
        }
      }

      applyTransform(angleRef.current)
      rafRef.current = window.requestAnimationFrame(step)
    }
    rafRef.current = window.requestAnimationFrame(step)
  }

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true
    startRef.current = {
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastT: performance.now(),
      moved: 0,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    const now = performance.now()
    const dx = e.clientX - startRef.current.lastX
    const dy = e.clientY - startRef.current.y
    const dt = Math.max(8, now - startRef.current.lastT)
    startRef.current.moved = Math.max(
      startRef.current.moved,
      Math.hypot(e.clientX - startRef.current.x, dy),
    )
    startRef.current.lastX = e.clientX
    startRef.current.lastT = now

    if (prefersReduced()) return

    const vx = dx / dt // px per ms
    const impulse = vx * 24
    if (Math.abs(vx) > 1.6) {
      // Fast flick imparts full spin momentum
      velRef.current = vx * 420
      angleRef.current += impulse
    } else {
      const target = Math.max(-maxTilt, Math.min(maxTilt, vx * maxTilt * 1.4))
      angleRef.current += (target - angleRef.current) * 0.45
      velRef.current = vx * 160
    }
    applyTransform(angleRef.current)
  }

  const finishDrag = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!draggingRef.current) return
    draggingRef.current = false
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    if (!cancelled && startRef.current.moved <= 6) {
      onTap?.()
    }
    if (!prefersReduced()) {
      startDecay()
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onTap?.()
    }
  }

  return (
    <div
      ref={elRef}
      role={onTap ? 'button' : undefined}
      tabIndex={onTap ? 0 : undefined}
      title={title}
      aria-label={ariaLabel}
      className={className ? `${s.velocityTilt} ${className}` : s.velocityTilt}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finishDrag(e, false)}
      onPointerCancel={(e) => finishDrag(e, true)}
      onKeyDown={onTap ? onKeyDown : undefined}
    >
      {children}
    </div>
  )
}
