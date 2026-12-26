import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { readString, STORAGE_KEYS, writeString } from './storage'

export type Theme = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const KEY = STORAGE_KEYS.theme
const DARK = '(prefers-color-scheme: dark)'

/** Canonical theme chrome & ink-transition colors (synced with :root tokens in index.css). */
export const THEME_PALETTE: Record<ResolvedTheme, { paper: string; inkRim: string; fallbackHalo: string }> = {
  light: {
    paper: '#f4efe6',
    inkRim: '#c89643',
    fallbackHalo: 'rgba(200,150,67,0.55)',
  },
  dark: {
    paper: '#12100e',
    inkRim: '#7c2d23',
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
let activeInkEl: HTMLElement | null = null

const INK_DURATION = 680
const INK_EASING = 'cubic-bezier(0.16, 1, 0.3, 1)'

function clearInkOverlay() {
  if (activeInkEl) {
    try {
      ;(activeInkEl as HTMLElement & { hidePopover?: () => void }).hidePopover?.()
    } catch { /* ignore */ }
    activeInkEl.remove()
    activeInkEl = null
  }
}

/**
 * Spawns a lightweight pointer-events-none Top-Layer ink-bloom halo with organic feTurbulence
 * displacement centered pixel-accurately at (x, y) so it expands in lockstep with the
 * View Transition clip-path from the exact clicked button (even above modal <dialog>s).
 */
function spawnInkBloom(x: number, y: number, maxR: number, next: 'light' | 'dark') {
  clearInkOverlay()
  const host = document.createElement('div')
  host.className = 'ss-ink-bloom'
  host.setAttribute('aria-hidden', 'true')
  // Use Top Layer popover when supported so the ink ring renders above open <dialog> modals too.
  if ('popover' in host) {
    host.setAttribute('popover', 'manual')
  }

  const w = window.innerWidth
  const h = window.innerHeight
  const filterId = `ss-ink-${Date.now()}`
  const palette = THEME_PALETTE[next]
  const inkCore = palette.paper
  const inkRim = palette.inkRim

  host.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="display:block;width:100%;height:100%;overflow:visible">
      <defs>
        <filter id="${filterId}" x="-50%" y="-50%" width="200%" height="200%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="3" seed="${(Date.now() % 97) + 1}" result="noise"/>
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="28" xChannelSelector="R" yChannelSelector="G"/>
        </filter>
      </defs>
      <g transform="translate(${x} ${y})" filter="url(#${filterId})">
        <circle cx="0" cy="0" r="10" fill="none" stroke="${inkCore}" stroke-width="22" opacity="0.82" class="ss-ink-ring-core"/>
        <circle cx="0" cy="0" r="10" fill="none" stroke="${inkRim}" stroke-width="9" opacity="0.5" class="ss-ink-ring-rim"/>
      </g>
    </svg>
  `
  document.documentElement.appendChild(host)
  try {
    ;(host as HTMLElement & { showPopover?: () => void }).showPopover?.()
  } catch { /* ignore if popover API unavailable */ }
  activeInkEl = host

  const core = host.querySelector<SVGCircleElement>('.ss-ink-ring-core')
  const rim = host.querySelector<SVGCircleElement>('.ss-ink-ring-rim')
  const endScale = Math.max(1, (maxR * 1.05) / 10)

  const animateRing = (el: SVGCircleElement | null, delay: number, peakOpacity: number) => {
    if (!el || typeof el.animate !== 'function') return null
    el.style.transformBox = 'view-box'
    el.style.transformOrigin = '0px 0px'
    return el.animate(
      [
        { transform: 'scale(0.05)', opacity: peakOpacity },
        { transform: `scale(${(endScale * 0.5).toFixed(2)})`, opacity: peakOpacity * 0.85, offset: 0.48 },
        { transform: `scale(${endScale.toFixed(2)})`, opacity: 0 },
      ],
      { duration: INK_DURATION + delay, delay, easing: INK_EASING, fill: 'forwards' },
    )
  }

  const a1 = animateRing(core, 0, 0.85)
  animateRing(rim, 25, 0.52)

  const cleanup = () => {
    if (activeInkEl === host) clearInkOverlay()
    else host.remove()
  }
  if (a1) a1.finished.finally(cleanup).catch(cleanup)
  else window.setTimeout(cleanup, INK_DURATION + 80)
}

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
  clearInkOverlay()

  const { x, y } = resolveOrigin(origin)
  const maxR = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  const doc = document as DocumentWithViewTransition

  if (typeof doc.startViewTransition === 'function') {
    try {
      const transition = doc.startViewTransition(() => {
        flushSync(() => {
          setTheme(t)
        })
      })
      activeTransition = transition
      transition.ready
        .then(() => {
          if (activeTransition !== transition) return
          spawnInkBloom(x, y, maxR, next)
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${Math.ceil(maxR * 1.04)}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: INK_DURATION,
              easing: INK_EASING,
              pseudoElement: '::view-transition-new(root)',
            },
          )
        })
        .catch(() => {
          clearInkOverlay()
        })
      transition.finished
        .finally(() => {
          if (activeTransition === transition) activeTransition = null
        })
        .catch(() => {})
      return next
    } catch {
      setTheme(t)
      return next
    }
  }

  // Fallback ink-circle overlay when View Transitions API is unavailable
  const overlay = document.createElement('div')
  overlay.className = 'ss-ink-fallback'
  overlay.setAttribute('aria-hidden', 'true')
  const size = Math.ceil(maxR * 2.1)
  overlay.style.left = `${x - size / 2}px`
  overlay.style.top = `${y - size / 2}px`
  overlay.style.width = `${size}px`
  overlay.style.height = `${size}px`
  const fallbackPalette = THEME_PALETTE[next]
  overlay.style.background = `radial-gradient(circle, ${fallbackPalette.paper} 68%, ${fallbackPalette.fallbackHalo} 86%, transparent 100%)`
  document.body.appendChild(overlay)
  spawnInkBloom(x, y, maxR, next)

  if (typeof overlay.animate === 'function') {
    const anim = overlay.animate(
      [
        { transform: 'scale(0)', opacity: 0.96 },
        { transform: 'scale(1)', opacity: 0.96, offset: 0.62 },
        { transform: 'scale(1.04)', opacity: 0 },
      ],
      { duration: INK_DURATION, easing: INK_EASING, fill: 'forwards' },
    )
    window.setTimeout(() => setTheme(t), 200)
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
