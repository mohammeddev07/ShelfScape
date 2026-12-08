// Pure cover design choices; no runtime imports so Node can run it directly in unit tests.
export type Family = 'gilt' | 'deco' | 'modern' | 'botanical' | 'label'
export interface Design { family: Family; foil: string; accent: string }
export const FAMILIES: Family[] = ['gilt', 'deco', 'modern', 'botanical', 'label']
const FOILS = ['#ecd29b', '#f4ead2', '#1c2320', '#23201c']
const ACCENTS = ['#c88b3b', '#a84a34', '#387270', '#873d4e', '#4c6587', '#b57b42', '#527358']

export function seed(text: string) {
  let n = 2166136261
  for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619)
  return n >>> 0
}
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
function mix(hex: string, pole: number, t: number) {
  return '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + pole * t).toString(16).padStart(2, '0')).join('')
}
/** Refines stored cloth colors into rich, deep architectural jewel & mineral tones that harmonize with the dark-emerald reading room without looking neon. */
export function enhanceCloth(hex: string, title = ''): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  let h = 0, s = 0, l = (max + min) / 2
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1))
    h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6 : max === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6
  }
  const shift = title ? ((seed(title) % 15) - 7) / 360 : 0
  h = (h + shift + 1) % 1
  // Rich, restrained bookcloth saturation (0.30–0.46) and deep velvet lightness (0.26–0.36) so warm gold/bone foil shines cleanly.
  s = Math.min(0.46, Math.max(0.30, s * 1.15 + 0.06))
  l = Math.min(0.36, Math.max(0.25, l * 0.96 + 0.03))
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h * 6) % 2 - 1)), m = l - c / 2
  const [r1, g1, b1] = h < 1 / 6 ? [c, x, 0] : h < 2 / 6 ? [x, c, 0] : h < 3 / 6 ? [0, c, x] : h < 4 / 6 ? [0, x, c] : h < 5 / 6 ? [x, 0, c] : [c, 0, x]
  return '#' + [r1, g1, b1].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')
}
export function design(title: string, color: string): Design {
  const n = seed(title)
  const best = FOILS.find(f => contrast(f, color) >= 4.5) ??
    FOILS.reduce((best, f) => contrast(f, color) > contrast(best, color) ? f : best)
  // No candidate reaches 4.5 on mid-tone cloth (e.g. #9b6b38), so lift the best one toward white or black until it does.
  const pole = contrast('#ffffff', color) > contrast('#000000', color) ? 255 : 0
  let foil = best
  for (let t = 0.1; contrast(foil, color) < 4.5 && t <= 1.01; t += 0.1) foil = mix(best, pole, t)
  // A seeded accent among those distinct enough from the cloth to read as a separate band.
  const ok = ACCENTS.filter(a => contrast(a, color) >= 1.7)
  return { family: FAMILIES[n % FAMILIES.length], foil, accent: ok.length ? ok[(n >>> 8) % ok.length] : ACCENTS[0] }
}
