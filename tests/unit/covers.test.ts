import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCoverSearchUrl, coverImageUrl, dominantColorFromRgba, pickBestCoverId } from '../../src/library/covers.ts'

test('dominantColorFromRgba extracts dominant cover pigment while ignoring white/black borders', () => {
  // 2 white border pixels + 2 rich forest-green pixels + 1 black text pixel
  const rgba = new Uint8ClampedArray([
    252, 252, 250, 255,
    250, 250, 248, 255,
    30, 82, 52, 255,
    34, 86, 56, 255,
    5, 5, 5, 255,
  ])
  assert.equal(dominantColorFromRgba(rgba), '#205436')
  assert.equal(dominantColorFromRgba(new Uint8ClampedArray([255, 255, 255, 255])), null)
})

test('buildCoverSearchUrl encodes title and optional author cleanly', () => {
  const withAuthor = buildCoverSearchUrl('Pride and Prejudice', 'Jane Austen')
  assert.ok(withAuthor.startsWith('https://openlibrary.org/search.json?'))
  assert.ok(withAuthor.includes('title=Pride+and+Prejudice'))
  assert.ok(withAuthor.includes('author=Jane+Austen'))

  const titleOnly = buildCoverSearchUrl('  Dune  ')
  assert.ok(titleOnly.includes('title=Dune'))
  assert.ok(!titleOnly.includes('author='))
})

test('coverImageUrl builds high-resolution Open Library URL with default=false', () => {
  assert.equal(coverImageUrl(12345), 'https://covers.openlibrary.org/b/id/12345-L.jpg?default=false')
  assert.equal(coverImageUrl(99, 'M'), 'https://covers.openlibrary.org/b/id/99-M.jpg?default=false')
})

test('pickBestCoverId returns the first positive numeric cover_i or null', () => {
  assert.equal(pickBestCoverId(undefined), null)
  assert.equal(pickBestCoverId([]), null)
  assert.equal(pickBestCoverId([{ title: 'No Cover' }, { cover_i: 0 }, { cover_i: 8231996 }]), 8231996)
})
