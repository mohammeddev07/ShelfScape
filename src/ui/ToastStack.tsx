import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { X } from '@phosphor-icons/react'
import { ToastContext } from './toastContext'
import type { ToastItem, ToastOptions } from './toastContext'
import './motion.css'
import s from './ui.module.css'

let nextToastSeq = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [paused, setPaused] = useState(false)
  const timers = useRef<Map<string, { remaining: number; startedAt: number; handle: number | null }>>(
    new Map(),
  )

  const dismiss = useCallback((id: string) => {
    const entry = timers.current.get(id)
    if (entry?.handle != null) window.clearTimeout(entry.handle)
    timers.current.delete(id)
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const scheduleDismiss = useCallback(
    (id: string, ms: number) => {
      if (ms <= 0) return
      const handle = window.setTimeout(() => dismiss(id), ms)
      timers.current.set(id, { remaining: ms, startedAt: performance.now(), handle })
    },
    [dismiss],
  )

  const push = useCallback(
    (options: ToastOptions): string => {
      const id = `toast-${nextToastSeq++}`
      const duration = options.duration ?? 4200
      const item: ToastItem = { ...options, id, duration }
      setToasts((prev) => [item, ...prev].slice(0, 8))
      if (!paused) {
        scheduleDismiss(id, duration)
      } else {
        timers.current.set(id, { remaining: duration, startedAt: performance.now(), handle: null })
      }
      return id
    },
    [paused, scheduleDismiss],
  )

  const clear = useCallback(() => {
    for (const entry of timers.current.values()) {
      if (entry.handle != null) window.clearTimeout(entry.handle)
    }
    timers.current.clear()
    setToasts([])
  }, [])

  useEffect(() => {
    const map = timers.current
    if (paused) {
      const now = performance.now()
      for (const [id, entry] of map.entries()) {
        if (entry.handle != null) {
          window.clearTimeout(entry.handle)
          const elapsed = now - entry.startedAt
          map.set(id, {
            remaining: Math.max(400, entry.remaining - elapsed),
            startedAt: now,
            handle: null,
          })
        }
      }
    } else {
      for (const [id, entry] of map.entries()) {
        if (entry.handle == null && entry.remaining > 0) {
          scheduleDismiss(id, entry.remaining)
        }
      }
    }
  }, [paused, scheduleDismiss])

  useEffect(() => {
    const map = timers.current
    return () => {
      for (const entry of map.values()) {
        if (entry.handle != null) window.clearTimeout(entry.handle)
      }
      map.clear()
    }
  }, [])

  return (
    <ToastContext.Provider value={{ toasts, push, dismiss, clear }}>
      {children}
      <ToastStack
        toasts={toasts}
        onDismiss={dismiss}
        onExpandedChange={setPaused}
      />
    </ToastContext.Provider>
  )
}

export interface ToastStackProps {
  toasts: ToastItem[]
  onDismiss: (id: string) => void
  onExpandedChange?: (expanded: boolean) => void
}

export function ToastStack({ toasts, onDismiss, onExpandedChange }: ToastStackProps) {
  const [expanded, setExpanded] = useState(false)
  const visible = toasts.slice(0, 4)
  const isExpanded = expanded && visible.length > 1

  useEffect(() => {
    onExpandedChange?.(isExpanded)
  }, [isExpanded, onExpandedChange])

  if (visible.length === 0) return null

  return (
    <div
      className={s.toastViewport}
      role="region"
      aria-label="Notifications"
      aria-live="polite"
    >
      <div
        className={s.toastPile}
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
        onFocus={() => setExpanded(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setExpanded(false)
          }
        }}
        onClick={() => {
          if (visible.length > 1 && !isExpanded) setExpanded(true)
        }}
      >
        {visible.map((toast, idx) => {
          const isFront = idx === 0
          const scale = Math.max(0.82, 1 - idx * 0.06)
          const offsetY = -idx * 10
          const opacity = Math.max(0.45, 1 - idx * 0.18)

          const cardStyle: CSSProperties = isExpanded
            ? { zIndex: visible.length - idx }
            : {
                zIndex: visible.length - idx,
                transform: `translateY(${offsetY}px) scale(${scale})`,
                opacity,
              }

          const cardClass = [
            s.toastCard,
            isExpanded
              ? s.toastCardExpanded
              : isFront
                ? s.toastCardFront
                : s.toastCardStacked,
          ].join(' ')

          const dotClass = [
            s.toastDot,
            toast.tone === 'success'
              ? s.toastDotSuccess
              : toast.tone === 'danger'
                ? s.toastDotDanger
                : '',
          ]
            .filter(Boolean)
            .join(' ')

          return (
            <div key={toast.id} className={cardClass} style={cardStyle} role="status">
              <span className={dotClass} aria-hidden="true" />
              <span className={s.toastMsg}>{toast.message}</span>
              {toast.action && (
                <button
                  type="button"
                  className={s.toastAction}
                  onClick={(e) => {
                    e.stopPropagation()
                    toast.action?.onClick()
                    onDismiss(toast.id)
                  }}
                >
                  {toast.action.label}
                </button>
              )}
              <button
                type="button"
                className={s.toastDismiss}
                aria-label="Dismiss notification"
                onClick={(e) => {
                  e.stopPropagation()
                  onDismiss(toast.id)
                }}
              >
                <X size={14} weight="bold" aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
