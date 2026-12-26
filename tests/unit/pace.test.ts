import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  estimateRemainingMinutes,
  formatCitation,
  formatMinutesLeft,
  getDailyGoalMinutes,
  setDailyGoalMinutes,
  todayReadingMinutes,
} from '../../src/reader/pace.ts'
import type { Session } from '../../src/db.ts'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null
    },
    key(index: number) {
      return [...store.keys()][index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

test('formatMinutesLeft formats sub-minute, minute, exact hour, and hour+minute durations', () => {
  assert.equal(formatMinutesLeft(-5), '< 1 min left')
  assert.equal(formatMinutesLeft(0), '< 1 min left')
  assert.equal(formatMinutesLeft(0.4), '< 1 min left')
  assert.equal(formatMinutesLeft(0.99), '< 1 min left')
  assert.equal(formatMinutesLeft(1), '~1 min left')
  assert.equal(formatMinutesLeft(6), '~6 min left')
  assert.equal(formatMinutesLeft(59.4), '~59 min left')
  assert.equal(formatMinutesLeft(60), '~1h left')
  assert.equal(formatMinutesLeft(120), '~2h left')
  assert.equal(formatMinutesLeft(135), '~2h 15m left')
  assert.equal(formatMinutesLeft(Number.NaN), '< 1 min left')
})

test('estimateRemainingMinutes uses valid wpm, falls back to 230, and clamps fraction', () => {
  // Missing or non-positive words returns null
  assert.equal(estimateRemainingMinutes(undefined, 0.2, 250), null)
  assert.equal(estimateRemainingMinutes(0, 0.2, 250), null)
  assert.equal(estimateRemainingMinutes(-100, 0.2, 250), null)

  // Valid WPM (60..1200)
  assert.equal(estimateRemainingMinutes(30_000, 0.5, 300), 50)
  assert.equal(estimateRemainingMinutes(6_000, 0, 60), 100)
  assert.equal(estimateRemainingMinutes(12_000, 0, 1200), 10)

  // Null or out-of-range WPM falls back to 230
  assert.equal(estimateRemainingMinutes(23_000, 0, null), 100)
  assert.equal(estimateRemainingMinutes(23_000, 0.5, 45), 50)
  assert.equal(estimateRemainingMinutes(23_000, 0.5, 1500), 50)

  // Fraction clamped to [0, 1]
  assert.equal(estimateRemainingMinutes(23_000, -0.5, 230), 100)
  assert.equal(estimateRemainingMinutes(23_000, 1, 230), 0)
  assert.equal(estimateRemainingMinutes(23_000, 1.4, 230), 0)
})

test('todayReadingMinutes sums only sessions starting on the same local calendar day', () => {
  const now = Date.UTC(2026, 10, 15, 18, 30) // TZ=UTC in test:unit
  const mk = (book: number, start: number, active: number): Session => ({
    book,
    start,
    end: start + active,
    active,
    from: 0,
    to: 0.1,
    advanced: 0.1,
  })

  const sessions: Session[] = [
    mk(1, Date.UTC(2026, 10, 14, 23, 59), 600_000), // yesterday
    mk(1, Date.UTC(2026, 10, 15, 0, 0), 300_000),   // today: 5 min
    mk(2, Date.UTC(2026, 10, 15, 12, 15), 450_000), // today: 7.5 min
    mk(1, Date.UTC(2026, 10, 16, 0, 0), 600_000),   // tomorrow
    mk(1, Date.UTC(2026, 10, 15, 14, 0), -50_000),  // invalid negative active ignored
  ]

  assert.equal(todayReadingMinutes(sessions, now), 12.5)
  assert.equal(todayReadingMinutes([], now), 0)
})

test('getDailyGoalMinutes and setDailyGoalMinutes persist and clamp to 5..240', () => {
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const mem = createMemoryStorage()
  Object.defineProperty(globalThis, 'localStorage', {
    value: mem,
    configurable: true,
    writable: true,
  })

  try {
    // Default is 20 when unset
    assert.equal(getDailyGoalMinutes(), 20)

    setDailyGoalMinutes(45)
    assert.equal(getDailyGoalMinutes(), 45)
    assert.equal(mem.getItem('shelfscape-daily-goal'), '45')

    // Clamping lower bound
    setDailyGoalMinutes(1)
    assert.equal(getDailyGoalMinutes(), 5)

    // Clamping upper bound
    setDailyGoalMinutes(600)
    assert.equal(getDailyGoalMinutes(), 240)

    // Rounds decimals
    setDailyGoalMinutes(32.6)
    assert.equal(getDailyGoalMinutes(), 33)

    // Corrupt stored value falls back to default
    mem.setItem('shelfscape-daily-goal', 'not-a-number')
    assert.equal(getDailyGoalMinutes(), 20)
  } finally {
    if (prevDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', prevDescriptor)
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage
    }
  }
})

test('formatCitation produces clean editorial quotes with optional author and location', () => {
  assert.equal(
    formatCitation('  Fear is   the mind-killer.\n', { title: 'Dune', author: 'Frank Herbert' }, 'Page 14'),
    '“Fear is the mind-killer.” — Frank Herbert, Dune (Page 14)',
  )
  assert.equal(
    formatCitation('So it goes.', { title: 'Slaughterhouse-Five', author: 'Kurt Vonnegut' }),
    '“So it goes.” — Kurt Vonnegut, Slaughterhouse-Five',
  )
  assert.equal(
    formatCitation('Call me Ishmael.', { title: 'Moby-Dick' }, 'Chapter 1'),
    '“Call me Ishmael.” — Moby-Dick (Chapter 1)',
  )
  assert.equal(
    formatCitation('Hello world', { title: 'Untitled', author: '   ' }, '  '),
    '“Hello world” — Untitled',
  )
})
