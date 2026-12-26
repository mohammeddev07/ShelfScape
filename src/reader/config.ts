import type { MarginWidth, PaperTheme, ReaderFont, ReaderLayout, ReaderSpacing, ReaderTypography } from './adapter'
import { readJson, STORAGE_KEYS, writeJson } from '../storage'

export type ResolvedPaperTheme = Exclude<PaperTheme, 'auto'>

export interface ReaderAppearance {
  paperTheme: PaperTheme
  dimmer: number
}

export const FONT_FAMILIES: Record<ReaderFont, string> = {
  serif: '"Iowan Old Style",Charter,"Palatino Linotype",Georgia,serif',
  sans: 'Geist,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
  mono: 'ui-monospace,"SFMono-Regular","SF Mono",Menlo,Consolas,monospace',
}

export const LINE_HEIGHTS: Record<ReaderSpacing, string> = {
  compact: '1.45',
  comfortable: '1.65',
  relaxed: '1.95',
}

export const MARGIN_PADDINGS: Record<MarginWidth, string> = {
  narrow: '12%',
  balanced: '6%',
  wide: '2%',
}

/** Single source of truth for reading paper themes shared between EPUB rendering and Reader UI swatches. */
export const PAPER_THEME_STYLES: Record<ResolvedPaperTheme, { bg: string; ink: string; link: string; dark: boolean }> = {
  paper: { bg: '#f6f4ef', ink: '#202024', link: '#8f5a10', dark: false },
  sepia: { bg: '#f5ecd9', ink: '#3b2a1a', link: '#8f5a10', dark: false },
  sage: { bg: '#e8efe9', ink: '#1a2b22', link: '#6f4e18', dark: false },
  night: { bg: '#141715', ink: '#e9dfcf', link: '#e3a94f', dark: true },
  contrast: { bg: '#080808', ink: '#ffffff', link: '#ffd166', dark: true },
}

export const FONT_OPTIONS: readonly { id: ReaderFont; label: string }[] = [
  { id: 'serif', label: 'Serif' },
  { id: 'sans', label: 'Sans' },
  { id: 'mono', label: 'Mono' },
]

export const SPACING_OPTIONS: readonly { id: ReaderSpacing; label: string }[] = [
  { id: 'compact', label: 'Compact' },
  { id: 'comfortable', label: 'Comfortable' },
  { id: 'relaxed', label: 'Relaxed' },
]

export const MARGIN_OPTIONS: readonly { id: MarginWidth; label: string }[] = [
  { id: 'narrow', label: 'Narrow' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'wide', label: 'Wide' },
]

export const PAPER_SWATCHES: readonly { id: PaperTheme; label: string; bg: string; fg: string }[] = [
  { id: 'auto', label: 'Auto', bg: 'linear-gradient(135deg, #f4efe6 50%, #141715 50%)', fg: '#8f5a10' },
  { id: 'paper', label: 'Paper', bg: PAPER_THEME_STYLES.paper.bg, fg: PAPER_THEME_STYLES.paper.ink },
  { id: 'sepia', label: 'Sepia', bg: PAPER_THEME_STYLES.sepia.bg, fg: PAPER_THEME_STYLES.sepia.ink },
  { id: 'sage', label: 'Sage', bg: PAPER_THEME_STYLES.sage.bg, fg: PAPER_THEME_STYLES.sage.ink },
  { id: 'night', label: 'Night', bg: PAPER_THEME_STYLES.night.bg, fg: PAPER_THEME_STYLES.night.ink },
  { id: 'contrast', label: 'High Contrast', bg: PAPER_THEME_STYLES.contrast.bg, fg: PAPER_THEME_STYLES.contrast.ink },
]

export const DEFAULT_PREFS: ReaderTypography = { font: 'serif', spacing: 'comfortable' }
export const DEFAULT_APPEARANCE: ReaderAppearance = { paperTheme: 'auto', dimmer: 0 }
export const DEFAULT_LAYOUT: ReaderLayout = { margin: 'balanced', spread: false, autoCropPdf: false }

const VALID_PAPER_THEMES = new Set<PaperTheme>(['auto', 'paper', 'sepia', 'sage', 'night', 'contrast'])

export function loadReaderPrefs(): ReaderTypography {
  return readJson<ReaderTypography>(STORAGE_KEYS.readerPrefs, DEFAULT_PREFS, (raw) => {
    const p = raw as Partial<ReaderTypography>
    return {
      font: p?.font === 'serif' || p?.font === 'sans' || p?.font === 'mono' ? p.font : DEFAULT_PREFS.font,
      spacing:
        p?.spacing === 'compact' || p?.spacing === 'comfortable' || p?.spacing === 'relaxed'
          ? p.spacing
          : DEFAULT_PREFS.spacing,
    }
  })
}

export const saveReaderPrefs = (prefs: ReaderTypography) => writeJson(STORAGE_KEYS.readerPrefs, prefs)

export function loadReaderAppearance(): ReaderAppearance {
  return readJson<ReaderAppearance>(STORAGE_KEYS.readerAppearance, DEFAULT_APPEARANCE, (raw) => {
    const p = raw as Partial<ReaderAppearance>
    const paperTheme =
      typeof p?.paperTheme === 'string' && VALID_PAPER_THEMES.has(p.paperTheme as PaperTheme)
        ? (p.paperTheme as PaperTheme)
        : DEFAULT_APPEARANCE.paperTheme
    const dimmer =
      typeof p?.dimmer === 'number' && Number.isFinite(p.dimmer)
        ? Math.min(0.45, Math.max(0, p.dimmer))
        : DEFAULT_APPEARANCE.dimmer
    return { paperTheme, dimmer }
  })
}

export const saveReaderAppearance = (appearance: ReaderAppearance) =>
  writeJson(STORAGE_KEYS.readerAppearance, appearance)

export function loadReaderLayout(): ReaderLayout {
  return readJson<ReaderLayout>(STORAGE_KEYS.readerLayout, DEFAULT_LAYOUT, (raw) => {
    const p = raw as Partial<ReaderLayout>
    return {
      margin: p?.margin === 'narrow' || p?.margin === 'balanced' || p?.margin === 'wide' ? p.margin : DEFAULT_LAYOUT.margin,
      spread: Boolean(p?.spread),
      autoCropPdf: Boolean(p?.autoCropPdf),
    }
  })
}

export const saveReaderLayout = (layout: ReaderLayout) => writeJson(STORAGE_KEYS.readerLayout, layout)
