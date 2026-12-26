import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evaluateSwipe } from '../../src/reader/swipe.ts'

const base = { dy: 0, dt: 240, width: 400, atStart: false, atEnd: false }

test('swipe left advances to next page (1) and swipe right returns to previous page (-1)', () => {
  const next = evaluateSwipe({ ...base, dx: -120, dy: 12 })
  assert.equal(next.direction, 1)
  assert.equal(next.resistedDx, -120)
  assert.equal(next.progress, 1)

  const prev = evaluateSwipe({ ...base, dx: 120, dy: -10 })
  assert.equal(prev.direction, -1)
  assert.equal(prev.resistedDx, 120)
  assert.equal(prev.progress, 1)
})

test('short slow drag cancels (0) while still reporting proportional progress', () => {
  const result = evaluateSwipe({ ...base, dx: -36, dy: 4, dt: 420 })
  assert.equal(result.direction, 0)
  assert.equal(result.resistedDx, -36)
  assert.ok(result.progress > 0 && result.progress < 1)
})

test('fast flick commits even with shorter distance', () => {
  const flickLeft = evaluateSwipe({ ...base, dx: -32, dy: 3, dt: 55 })
  assert.equal(flickLeft.direction, 1)
  assert.equal(flickLeft.resistedDx, -32)

  const flickRight = evaluateSwipe({ ...base, dx: 30, dy: 2, dt: 50 })
  assert.equal(flickRight.direction, -1)
  assert.equal(flickRight.resistedDx, 30)

  // Too short even if very fast (< 24px) must not commit
  const tooShort = evaluateSwipe({ ...base, dx: -20, dy: 0, dt: 20 })
  assert.equal(tooShort.direction, 0)
})

test('vertical scroll dominates and returns 0 with zero progress', () => {
  const verticalDown = evaluateSwipe({ ...base, dx: -40, dy: 60 })
  assert.equal(verticalDown.direction, 0)
  assert.equal(verticalDown.resistedDx, 0)
  assert.equal(verticalDown.progress, 0)

  // Exactly on the 1.25 boundary still yields to vertical scroll
  const boundary = evaluateSwipe({ ...base, dx: 50, dy: 40 })
  assert.equal(boundary.direction, 0)
  assert.equal(boundary.resistedDx, 0)
  assert.equal(boundary.progress, 0)

  // Zero movement
  const zero = evaluateSwipe({ ...base, dx: 0, dy: 0 })
  assert.equal(zero.direction, 0)
  assert.equal(zero.resistedDx, 0)
  assert.equal(zero.progress, 0)
})

test('rubber-band resistance damps displacement and blocks page turn at start and end', () => {
  const startBlocked = evaluateSwipe({ ...base, dx: 160, dy: 5, atStart: true, atEnd: false })
  assert.equal(startBlocked.direction, 0)
  assert.ok(startBlocked.resistedDx > 0 && startBlocked.resistedDx < 60)
  assert.ok(startBlocked.progress > 0 && startBlocked.progress <= 0.35)

  // Even a fast flick at the start is blocked
  const startFlick = evaluateSwipe({ ...base, dx: 45, dy: 0, dt: 40, atStart: true, atEnd: false })
  assert.equal(startFlick.direction, 0)

  const endBlocked = evaluateSwipe({ ...base, dx: -160, dy: -5, atStart: false, atEnd: true })
  assert.equal(endBlocked.direction, 0)
  assert.ok(endBlocked.resistedDx < 0 && endBlocked.resistedDx > -60)
  assert.ok(endBlocked.progress > 0 && endBlocked.progress <= 0.35)

  // Swiping away from the boundary still works normally
  const awayFromStart = evaluateSwipe({ ...base, dx: -120, dy: 0, atStart: true, atEnd: false })
  assert.equal(awayFromStart.direction, 1)
  assert.equal(awayFromStart.resistedDx, -120)

  const awayFromEnd = evaluateSwipe({ ...base, dx: 120, dy: 0, atStart: false, atEnd: true })
  assert.equal(awayFromEnd.direction, -1)
  assert.equal(awayFromEnd.resistedDx, 120)
})
