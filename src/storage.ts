/** Centralized localStorage keys to avoid magic strings scattered across modules. */
export const STORAGE_KEYS = {
  theme: 'shelfscape-theme',
  readerPrefs: 'shelfscape-reader-prefs',
  readerAppearance: 'shelfscape-reader-appearance',
  readerLayout: 'shelfscape-reader-layout',
  dailyGoal: 'shelfscape-daily-goal',
} as const

export function readString(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
  } catch {
    return null
  }
}

export function writeString(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function readJson<T>(key: string, fallback: T, validate?: (raw: unknown) => T): T {
  const raw = readString(key)
  if (!raw) return fallback
  try {
    const parsed: unknown = JSON.parse(raw)
    return validate ? validate(parsed) : (parsed as T)
  } catch {
    return fallback
  }
}

export function writeJson(key: string, value: unknown): boolean {
  try {
    return writeString(key, JSON.stringify(value))
  } catch {
    return false
  }
}

/** Copies plain text to clipboard with a legacy execCommand fallback for restricted contexts. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}
