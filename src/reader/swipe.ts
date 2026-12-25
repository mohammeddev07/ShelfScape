export interface SwipeEvaluationInput {
  dx: number
  dy: number
  dt: number
  width: number
  atStart: boolean
  atEnd: boolean
}

export interface SwipeEvaluation {
  direction: -1 | 0 | 1
  resistedDx: number
  progress: number
}

export interface SwipeDragState {
  active: boolean
  dx: number
  resistedDx: number
  direction: -1 | 0 | 1
  progress: number
  committing: boolean
  blocked: boolean
}

export interface SwipeNavigationOptions {
  getWidth: () => number
  canStep: (dir: -1 | 1) => boolean
  shouldHandle?: (dir: -1 | 1) => boolean
  onDrag?: (state: SwipeDragState) => void
  onStep: (dir: -1 | 1) => void
  onTapCenter?: () => void
  signal?: AbortSignal
}

const ANGLE_LOCK_RATIO = 1.25
const LOCK_DISTANCE_PX = 8
const MIN_COMMIT_PX = 40
const WIDTH_COMMIT_RATIO = 0.18
const FLICK_MIN_PX = 24
const FLICK_MIN_VELOCITY = 0.42 // px / ms
const TAP_MAX_DISTANCE_PX = 8
const TAP_MAX_DURATION_MS = 280
const INTERACTIVE_SELECTOR = 'button, a, input, select, textarea, [role="toolbar"]'

/**
 * Pure swipe evaluator used both for live drag feedback and commit decision on release.
 * Swipe left (dx < 0) -> next page (1); swipe right (dx > 0) -> previous page (-1).
 */
export function evaluateSwipe(input: SwipeEvaluationInput): SwipeEvaluation {
  const { dx, dy, dt, width, atStart, atEnd } = input
  const absDx = Math.abs(dx)
  const absDy = Math.abs(dy)

  if (absDx === 0 || absDx <= absDy * ANGLE_LOCK_RATIO) {
    return { direction: 0, resistedDx: 0, progress: 0 }
  }

  const safeWidth = Math.max(1, width)
  const threshold = Math.max(MIN_COMMIT_PX, safeWidth * WIDTH_COMMIT_RATIO)
  const intended: -1 | 1 = dx < 0 ? 1 : -1
  const blocked = (intended === -1 && atStart) || (intended === 1 && atEnd)

  if (blocked) {
    // Smooth rubber-band damping that never reaches the commit threshold.
    const damped = (absDx * 0.28) / (1 + absDx / Math.max(120, safeWidth * 0.5))
    const resistedDx = Math.sign(dx) * damped
    const progress = Math.min(0.35, damped / threshold)
    return { direction: 0, resistedDx, progress }
  }

  const safeDt = Math.max(1, dt)
  const velocity = absDx / safeDt
  const commits = absDx >= threshold || (absDx >= FLICK_MIN_PX && velocity >= FLICK_MIN_VELOCITY)
  const progress = Math.min(1, absDx / threshold)

  return {
    direction: commits ? intended : 0,
    resistedDx: dx,
    progress,
  }
}

function getWindow(target: Document | HTMLElement): Window | null {
  if ('defaultView' in target) return target.defaultView
  return target.ownerDocument?.defaultView ?? null
}

function isInteractive(node: EventTarget | null): boolean {
  if (!node || typeof node !== 'object') return false
  const candidate = 'closest' in node
    ? (node as Element)
    : ('parentElement' in node ? (node as Node).parentElement : null)
  return Boolean(candidate && typeof candidate.closest === 'function' && candidate.closest(INTERACTIVE_SELECTOR))
}

function getRelativeX(target: Document | HTMLElement, clientX: number, width: number): number {
  if ('getBoundingClientRect' in target && typeof target.getBoundingClientRect === 'function') {
    const rect = target.getBoundingClientRect()
    return (clientX - rect.left) / Math.max(1, rect.width)
  }
  return clientX / Math.max(1, width)
}

function getTouchCoords(touch: Touch): { x: number; y: number } {
  // Prefer screen coordinates so translating the host/iframe during drag never feeds back into dx/dy.
  const hasScreen = touch.screenX !== 0 || touch.screenY !== 0
  return {
    x: hasScreen ? touch.screenX : touch.clientX,
    y: hasScreen ? touch.screenY : touch.clientY,
  }
}
function findTouch(list: TouchList, id: number | null): Touch | undefined {
  if (id === null) return undefined
  for (let i = 0; i < list.length; i++) {
    const item = list[i]
    if (item && item.identifier === id) return item
  }
  return undefined
}

export function attachSwipeNavigation(
  target: Document | HTMLElement,
  options: SwipeNavigationOptions,
): () => void {
  if (options.signal?.aborted) return () => {}

  let tracking = false
  let touchId: number | null = null
  let startX = 0
  let startY = 0
  let startTime = 0
  let lock: 'none' | 'horizontal' | 'vertical' = 'none'
  let dragging = false

  const hasSelection = (): boolean => {
    const sel = getWindow(target)?.getSelection()
    return Boolean(sel && !sel.isCollapsed)
  }

  const reset = () => {
    if (dragging) {
      options.onDrag?.({
        active: false,
        dx: 0,
        resistedDx: 0,
        direction: 0,
        progress: 0,
        committing: false,
        blocked: false,
      })
    }
    tracking = false
    touchId = null
    lock = 'none'
    dragging = false
  }

  const onTouchStart = (e: Event) => {
    const event = e as TouchEvent
    if (event.touches.length !== 1) {
      if (tracking) reset()
      return
    }
    if (hasSelection() || isInteractive(event.target)) return
    const touch = event.touches[0]
    if (!touch) return
    const pt = getTouchCoords(touch)
    tracking = true
    touchId = touch.identifier
    startX = pt.x
    startY = pt.y
    startTime = Date.now()
    lock = 'none'
    dragging = false
  }

  const onTouchMove = (e: Event) => {
    const event = e as TouchEvent
    if (!tracking) return
    if (event.touches.length > 1 || hasSelection()) {
      reset()
      return
    }
    const touch = findTouch(event.touches, touchId)
    if (!touch) return

    const pt = getTouchCoords(touch)
    const dx = pt.x - startX
    const dy = pt.y - startY

    if (lock === 'vertical') return

    if (lock === 'none') {
      if (Math.hypot(dx, dy) < LOCK_DISTANCE_PX) return
      if (Math.abs(dx) > Math.abs(dy) * ANGLE_LOCK_RATIO) {
        const intended: -1 | 1 = dx < 0 ? 1 : -1
        if (options.shouldHandle && !options.shouldHandle(intended)) {
          lock = 'vertical'
          return
        }
        lock = 'horizontal'
      } else {
        lock = 'vertical'
        return
      }
    }

    if (event.cancelable) event.preventDefault()

    const width = Math.max(1, options.getWidth())
    const atStart = !options.canStep(-1)
    const atEnd = !options.canStep(1)
    const dt = Math.max(1, Date.now() - startTime)
    const evaluated = evaluateSwipe({ dx, dy: 0, dt, width, atStart, atEnd })
    const intended: -1 | 0 | 1 = dx < 0 ? 1 : dx > 0 ? -1 : 0
    const blocked = (intended === -1 && atStart) || (intended === 1 && atEnd)

    dragging = true
    options.onDrag?.({
      active: true,
      dx,
      resistedDx: evaluated.resistedDx,
      direction: intended,
      progress: evaluated.progress,
      committing: evaluated.direction !== 0,
      blocked,
    })
  }

  const onTouchEnd = (e: Event) => {
    const event = e as TouchEvent
    if (!tracking) return
    const touch = findTouch(event.changedTouches, touchId)
    if (!touch) return

    const pt = getTouchCoords(touch)
    const dx = pt.x - startX
    const dy = pt.y - startY
    const dt = Math.max(1, Date.now() - startTime)
    const moved = Math.hypot(dx, dy)
    const width = Math.max(1, options.getWidth())
    const wasHorizontal = lock === 'horizontal'
    const wasNone = lock === 'none'

    reset()

    if (hasSelection()) return

    if (wasHorizontal) {
      const atStart = !options.canStep(-1)
      const atEnd = !options.canStep(1)
      const evaluated = evaluateSwipe({ dx, dy: 0, dt, width, atStart, atEnd })
      if (evaluated.direction !== 0) {
        options.onStep(evaluated.direction)
      }
      return
    }

    if (wasNone && moved < TAP_MAX_DISTANCE_PX && dt < TAP_MAX_DURATION_MS) {
      if (isInteractive(event.target)) return
      const relX = getRelativeX(target, touch.clientX, width)
      if (relX < 0.22) {
        if (options.canStep(-1)) options.onStep(-1)
      } else if (relX > 0.78) {
        if (options.canStep(1)) options.onStep(1)
      } else if (relX >= 0.25 && relX <= 0.75) {
        options.onTapCenter?.()
      }
    }
  }

  const onTouchCancel = () => {
    if (tracking) reset()
  }

  target.addEventListener('touchstart', onTouchStart, { passive: true })
  target.addEventListener('touchmove', onTouchMove, { passive: false })
  target.addEventListener('touchend', onTouchEnd, { passive: true })
  target.addEventListener('touchcancel', onTouchCancel, { passive: true })

  let detached = false
  const detach = () => {
    if (detached) return
    detached = true
    reset()
    target.removeEventListener('touchstart', onTouchStart)
    target.removeEventListener('touchmove', onTouchMove)
    target.removeEventListener('touchend', onTouchEnd)
    target.removeEventListener('touchcancel', onTouchCancel)
    options.signal?.removeEventListener('abort', detach)
  }

  options.signal?.addEventListener('abort', detach, { once: true })
  return detach
}
