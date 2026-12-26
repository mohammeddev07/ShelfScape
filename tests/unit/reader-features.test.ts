import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  computeWhiteMargins,
  extractSnippet,
  findTextMatches,
  isFootnoteTrigger,
  resolvePaperTheme,
} from '../../src/reader/adapter.ts'

test('extractSnippet centers around a case-insensitive match with ellipses on long text', () => {
  const prose =
    'In the quiet library at the edge of town, an ancient leather-bound Atlas lay open on a reading desk bathed in amber lamplight while rain drummed steadily against the tall leaded windows.'
  const snippet = extractSnippet(prose, 'atlas', 70)
  assert.ok(snippet.includes('Atlas'), `expected snippet to contain match, got: ${snippet}`)
  assert.ok(snippet.startsWith('…'), `expected leading ellipsis, got: ${snippet}`)
  assert.ok(snippet.endsWith('…'), `expected trailing ellipsis, got: ${snippet}`)
  assert.ok(snippet.length <= 74, `expected concise snippet, got length ${snippet.length}`)
})

test('extractSnippet handles edge bounds at start, end, short text, and missing queries', () => {
  const short = 'Short passage about stars.'
  assert.equal(extractSnippet(short, 'stars', 110), short)

  const longText =
    'Beginning with a distinctive keyword right at the very start of a much longer paragraph that continues on and on past the maximum snippet length threshold.'
  const startHit = extractSnippet(longText, 'Beginning', 60)
  assert.ok(startHit.startsWith('Beginning'))
  assert.ok(startHit.endsWith('…'))

  const endHit = extractSnippet(longText, 'threshold.', 60)
  assert.ok(endHit.startsWith('…'))
  assert.ok(endHit.endsWith('threshold.'))

  const missing = extractSnippet(longText, 'nonexistent', 40)
  assert.ok(missing.startsWith('Beginning'))
  assert.ok(missing.endsWith('…'))

  assert.equal(extractSnippet('   \n\t  ', 'query'), '')
})

test('findTextMatches finds multiple case-insensitive matches and respects limit', () => {
  const text = 'Alpha beta ALPHA gamma alpha delta Alpha epsilon.'
  const all = findTextMatches(text, 'alpha', 10, 60)
  assert.equal(all.length, 4)
  assert.deepEqual(
    all.map(m => m.match),
    ['Alpha', 'ALPHA', 'alpha', 'Alpha'],
  )

  const capped = findTextMatches(text, 'alpha', 2, 60)
  assert.equal(capped.length, 2)

  // Queries shorter than 2 characters return no matches
  assert.deepEqual(findTextMatches(text, 'a'), [])
  assert.deepEqual(findTextMatches(text, '   '), [])
})

test('resolvePaperTheme resolves auto against app theme and preserves explicit paper themes', () => {
  assert.equal(resolvePaperTheme('auto', 'light'), 'paper')
  assert.equal(resolvePaperTheme('auto', 'dark'), 'night')
  assert.equal(resolvePaperTheme('sepia', 'dark'), 'sepia')
  assert.equal(resolvePaperTheme('sage', 'light'), 'sage')
  assert.equal(resolvePaperTheme('contrast', 'light'), 'contrast')
  assert.equal(resolvePaperTheme('paper', 'dark'), 'paper')
})

test('isFootnoteTrigger detects semantic roles, epub:type, superscripts, and short note markers', () => {
  assert.equal(isFootnoteTrigger({ epubType: 'noteref', text: 'Note 1' }), true)
  assert.equal(isFootnoteTrigger({ role: 'doc-noteref', text: 'see note' }), true)
  assert.equal(isFootnoteTrigger({ inSup: true, text: 'a' }), true)
  assert.equal(isFootnoteTrigger({ text: '[12]' }), true)
  assert.equal(isFootnoteTrigger({ text: '†' }), true)
  assert.equal(isFootnoteTrigger({ text: 'Chapter 4: The Return' }), false)
})

test('computeWhiteMargins detects white page borders and caps each side at maxFraction', () => {
  const width = 100
  const height = 100
  const rgba = new Uint8ClampedArray(width * height * 4)
  // Fill pure white background
  rgba.fill(255)
  // Draw dark ink box in [20..79, 25..74] (20% left/right, 25% top/bottom)
  for (let y = 25; y < 75; y++) {
    for (let x = 20; x < 80; x++) {
      const idx = (y * width + x) * 4
      rgba[idx] = 20
      rgba[idx + 1] = 20
      rgba[idx + 2] = 20
      rgba[idx + 3] = 255
    }
  }
  const margins = computeWhiteMargins(rgba, width, height, 0.14, 0.015)
  assert.equal(margins.left, 0.14)
  assert.equal(margins.right, 0.14)
  assert.equal(margins.top, 0.14)
  assert.equal(margins.bottom, 0.14)

  // Blank white page returns zero margins (no crop)
  const blank = new Uint8ClampedArray(width * height * 4).fill(255)
  assert.deepEqual(computeWhiteMargins(blank, width, height), { left: 0, right: 0, top: 0, bottom: 0 })
})
