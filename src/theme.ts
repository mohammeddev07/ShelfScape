import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { readString, STORAGE_KEYS, writeString } from './storage'

export type Theme = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const KEY = STORAGE_KEYS.theme
const DARK = '(prefers-color-scheme: dark)'

/** Canonical theme chrome & ink-transition colors (synced with :root tokens in index.css). */
export const THEME_PALETTE: Record<ResolvedTheme, { paper: string; fallbackHalo: string }> = {
  light: {
    paper: '#f4efe6',
    fallbackHalo: 'rgba(200,150,67,0.55)',
  },
  dark: {
    paper: '#12100e',
    fallbackHalo: 'rgba(124,45,35,0.65)',
  },
}

let memory: Theme = 'system'   // used when storage is blocked
export function getTheme(): Theme {
  const t = readString(KEY)
  return t === 'light' || t === 'dark' ? t : t === null ? memory : 'system'
}
const resolve = (): ResolvedTheme => {
  const t = getTheme()
  return t === 'system' ? (matchMedia(DARK).matches ? 'dark' : 'light') : t
}
export function applyTheme(): ResolvedTheme {
  const mode = resolve()
  document.documentElement.dataset.theme = mode
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_PALETTE[mode].paper)
  return mode
}
export function setTheme(t: Theme) {
  memory = t
  writeString(KEY, t)
  applyTheme()
  dispatchEvent(new CustomEvent(KEY))
}
function subscribe(cb: () => void) {
  const mq = matchMedia(DARK)
  const change = () => { applyTheme(); cb() }
  addEventListener(KEY, cb); mq.addEventListener('change', change)
  return () => { removeEventListener(KEY, cb); mq.removeEventListener('change', change) }
}
export const useTheme = () => useSyncExternalStore(subscribe, getTheme)
export const useResolvedTheme = () => useSyncExternalStore(subscribe, resolve)

type ViewTransitionLike = {
  ready: Promise<void>
  finished: Promise<void>
  skipTransition?: () => void
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => ViewTransitionLike
}

let activeTransition: ViewTransitionLike | null = null

const INK_DURATION = 520
const INK_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)'

function resolveOrigin(origin?: { x: number; y: number } | HTMLElement | null): { x: number; y: number } {
  if (origin && 'getBoundingClientRect' in origin) {
    const rect = origin.getBoundingClientRect()
    if (rect.width > 0 || rect.height > 0) {
      return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) }
    }
  }
  if (origin && 'x' in origin && 'y' in origin && typeof origin.x === 'number' && typeof origin.y === 'number') {
    return { x: Math.round(origin.x), y: Math.round(origin.y) }
  }
  return { x: Math.round(window.innerWidth / 2), y: Math.round(window.innerHeight / 2) }
}

export function setThemeWithInk(
  t: Theme,
  origin?: { x: number; y: number } | HTMLElement | null,
): 'light' | 'dark' {
  const before = resolve()
  const next: 'light' | 'dark' =
    t === 'system' ? (matchMedia(DARK).matches ? 'dark' : 'light') : t

  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || before === next) {
    setTheme(t)
    return next
  }

  // Cancel any in-flight view transition so rapid clicks never glitch or freeze
  if (activeTransition) {
    try { activeTransition.skipTransition?.() } catch { /* ignore */ }
    activeTransition = null
  }

  const { x, y } = resolveOrigin(origin)
  const maxR = Math.ceil(Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) * 1.02)
  const doc = document as DocumentWithViewTransition

  if (typeof doc.startViewTransition === 'function') {
    try {
      // Temporarily pause element CSS transitions so the new-root snapshot captures final target colors cleanly.
      document.documentElement.classList.add('ss-theme-switching')
      const transition = doc.startViewTransition(() => {
        flushSync(() => {
          setTheme(t)
        })
      })
      activeTransition = transition
      transition.ready
        .then(() => {
          if (activeTransition !== transition) return
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${maxR}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: INK_DURATION,
              easing: INK_EASING,
              pseudoElement: '::view-transition-new(root)',
            },
          )
        })
        .catch(() => {})
      transition.finished
        .finally(() => {
          document.documentElement.classList.remove('ss-theme-switching')
          if (activeTransition === transition) activeTransition = null
        })
        .catch(() => {})
      return next
    } catch {
      document.documentElement.classList.remove('ss-theme-switching')
      setTheme(t)
      return next
    }
  }

  // GPU-composited radial ink fallback when View Transitions API is unavailable
  const overlay = document.createElement('div')
  overlay.className = 'ss-ink-fallback'
  overlay.setAttribute('aria-hidden', 'true')
  const size = Math.ceil(maxR * 2)
  overlay.style.left = `${x - maxR}px`
  overlay.style.top = `${y - maxR}px`
  overlay.style.width = `${size}px`
  overlay.style.height = `${size}px`
  const fallbackPalette = THEME_PALETTE[next]
  overlay.style.background = `radial-gradient(circle, ${fallbackPalette.paper} 72%, ${fallbackPalette.fallbackHalo} 90%, transparent 100%)`
  document.body.appendChild(overlay)

  if (typeof overlay.animate === 'function') {
    const anim = overlay.animate(
      [
        { transform: 'scale(0)', opacity: 0.96 },
        { transform: 'scale(1)', opacity: 0.96, offset: 0.65 },
        { transform: 'scale(1)', opacity: 0 },
      ],
      { duration: INK_DURATION, easing: INK_EASING, fill: 'forwards' },
    )
    window.setTimeout(() => setTheme(t), 180)
    anim.finished.finally(() => overlay.remove())
  } else {
    setTheme(t)
    overlay.remove()
  }

  return next
}

export function toggleThemeWithInk(origin?: { x: number; y: number } | HTMLElement | null): 'light' | 'dark' {
  const next: 'light' | 'dark' = resolve() === 'dark' ? 'light' : 'dark'
  return setThemeWithInk(next, origin)
}
