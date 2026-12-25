import type { Session } from '../db'
import { readString, STORAGE_KEYS, writeString } from '../storage.ts'

const DEFAULT_DAILY_GOAL = 20
const MIN_DAILY_GOAL = 5
const MAX_DAILY_GOAL = 240
const DEFAULT_WPM = 230
const MIN_VALID_WPM = 60
const MAX_VALID_WPM = 1200

/** Formats remaining reading minutes into a concise, human-friendly string. */
export function formatMinutesLeft(mins: number): string {
  if (!Number.isFinite(mins) || mins < 1) return '< 1 min left'
  const rounded = Math.round(mins)
  if (rounded < 1) return '< 1 min left'
  if (rounded < 60) return `~${rounded} min left`
  const h = Math.floor(rounded / 60)
  const m = rounded % 60
  return m === 0 ? `~${h}h left` : `~${h}h ${m}m left`
}

/**
 * Estimates remaining reading minutes from total word count, current progress fraction (0..1),
 * and observed words-per-minute (falling back to 230 wpm when null or outside 60..1200).
 */
export function estimateRemainingMinutes(
  words: number | undefined,
  fraction: number,
  wpm: number | null,
): number | null {
  if (!words || !Number.isFinite(words) || words <= 0) return null
  const effectiveWpm =
    wpm !== null && Number.isFinite(wpm) && wpm >= MIN_VALID_WPM && wpm <= MAX_VALID_WPM
      ? wpm
      : DEFAULT_WPM
  const safeFraction = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0
  return Math.max(0, Math.round((words * (1 - safeFraction)) / effectiveWpm))
}

/** Sums active reading time for sessions whose `start` falls on the same local calendar day as `now`, in minutes (rounded to 1 decimal). */
export function todayReadingMinutes(sessions: Session[], now: number = Date.now()): number {
  const ref = new Date(now)
  const year = ref.getFullYear()
  const month = ref.getMonth()
  const day = ref.getDate()

  let totalMs = 0
  for (const s of sessions) {
    if (!Number.isFinite(s.start) || !Number.isFinite(s.active) || s.active <= 0) continue
    const d = new Date(s.start)
    if (d.getFullYear() === year && d.getMonth() === month && d.getDate() === day) {
      totalMs += s.active
    }
  }
  return Math.round((totalMs / 60_000) * 10) / 10
}

function clampDailyGoal(mins: number): number {
  if (!Number.isFinite(mins)) return DEFAULT_DAILY_GOAL
  return Math.min(MAX_DAILY_GOAL, Math.max(MIN_DAILY_GOAL, Math.round(mins)))
}

/** Reads the user's daily reading goal in minutes from localStorage (default 20, clamped 5..240). */
export function getDailyGoalMinutes(): number {
  const raw = readString(STORAGE_KEYS.dailyGoal)
  if (raw === null) return DEFAULT_DAILY_GOAL
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? clampDailyGoal(parsed) : DEFAULT_DAILY_GOAL
}

/** Persists the user's daily reading goal in minutes (clamped 5..240) to localStorage. */
export function setDailyGoalMinutes(mins: number): void {
  writeString(STORAGE_KEYS.dailyGoal, String(clampDailyGoal(mins)))
}

/** Formats a passage quote with clean editorial attribution and optional location. */
export function formatCitation(
  quote: string,
  book: { title: string; author?: string },
  where?: string,
): string {
  const cleanQuote = quote.replace(/\s+/g, ' ').trim()
  const author = book.author?.trim() ?? ''
  const title = book.title.trim()
  const loc = where?.trim() ?? ''
  return `“${cleanQuote}” — ${author ? `${author}, ` : ''}${title}${loc ? ` (${loc})` : ''}`
}
