import ePub, { EpubCFI, type Contents, type Location as EpubLocation, type NavItem } from 'epubjs'
import {
  extractSnippet,
  isFootnoteTrigger,
  resolvePaperTheme,
  type MarginWidth,
  type Paint,
  type PaperTheme,
  type ReaderAdapter,
  type ReaderInput,
  type ReaderLayout,
  type ReaderTypography,
  type SearchHit,
} from './adapter'
import {
  FONT_FAMILIES,
  LINE_HEIGHTS,
  MARGIN_PADDINGS,
  PAPER_THEME_STYLES,
} from './config'
import type { Location } from '../db'
import { countWords } from '../stats/core'
import { COLORS } from '../annotations/core'
import { attachSwipeNavigation } from './swipe'

const MAX_SEARCH_HITS = 80
const MAX_FOOTNOTE_CHARS = 1200
const MAX_VISIBLE_TEXT_CHARS = 4000

// Installed before epub.js serializes a chapter into its script-disabled iframe.
function secureChapter(doc: Document) {
  doc.querySelectorAll('script,iframe,frame,object,embed,form,meta[http-equiv],link[rel="preload"],link[rel="prefetch"]').forEach(el => el.remove())
  for (const element of doc.querySelectorAll('*')) {
    for (const attr of [...element.attributes]) {
      if (/^on/i.test(attr.name) || ['href','src','xlink:href','action','poster'].includes(attr.name) &&
        /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(attr.value.trim()) && !attr.value.startsWith('data:image/')) element.removeAttribute(attr.name)
    }
  }
  const head = doc.querySelector('head')
  if (!head) throw new Error('The chapter has no document head.')
  const policy = doc.createElementNS('http://www.w3.org/1999/xhtml','meta')
  policy.setAttribute('http-equiv','Content-Security-Policy')
  policy.setAttribute('content',"default-src 'none'; img-src data: blob:; style-src 'unsafe-inline' blob: data:; font-src blob: data:; media-src blob: data:; form-action 'none'")
  head.prepend(policy)
}
// epub.js encodes element boundary points (triple-click, selectNodeContents) as text offsets, so anchor them in text nodes.
function textRange(range: Range) {
  const root = range.commonAncestorContainer, walker = root.ownerDocument!.createTreeWalker(root,NodeFilter.SHOW_TEXT), texts: Node[] = []
  while (walker.nextNode()) if (walker.currentNode.textContent && range.intersectsNode(walker.currentNode)) texts.push(walker.currentNode)
  const first = texts[0], last = texts.at(-1)
  if (!first || !last) return range
  const text = range.cloneRange()
  if (first !== range.startContainer) text.setStart(first,0)
  if (last !== range.endContainer) text.setEnd(last,last.textContent!.length)
  return text
}
export async function openEpub(input: ReaderInput): Promise<ReaderAdapter> {
  const { element,signal,change } = input
  const book = ePub({ replacements:'blobUrl' })
  let opened = false, font = 100, last: Location | undefined, measuring: Promise<unknown> = Promise.resolve()
  // book.destroy() mid-load makes the section's pending load throw "reading 'content'"; inside locations.generate()
  // that rejection lands on a queue promise nobody handles. Drop the queued sections and destroy once the load in flight settles.
  const cleanup = () => {
    if (!opened) return
    const generating = book.locations as unknown as { q?: { clear(): void } }   // epub.js internals: its task queue
    generating.q?.clear()
    measuring.then(() => book.destroy(),() => book.destroy())
  }
  signal.addEventListener('abort',cleanup,{ once:true })
  try {
    await book.open(await input.file.arrayBuffer(),'binary')
    await book.ready
    opened = true
    signal.throwIfAborted()
    book.spine.hooks.content.register(secureChapter)
    const rendition = book.renderTo(element,{ width:'100%',height:'100%',spread:'none',flow:'paginated',allowScriptedContent:false })
    const contents: {title:string;target:string}[] = []
    function flatten(items: NavItem[]) {
      for (const item of items) {
        if (item.href && !/^(?:[a-z]+:|\/\/)/i.test(item.href)) contents.push({ title:item.label.trim(),target:item.href })
        if (item.subitems) flatten(item.subitems)
      }
    }
    flatten(book.navigation.toc)
    let activePrefs: ReaderTypography = { font: 'serif', spacing: 'comfortable' }
    let activePaper: PaperTheme = 'auto'
    let activeMargin: MarginWidth | undefined
    let activeSpread = false
    let activeLinkColor = PAPER_THEME_STYLES.paper.link
    const syncChapterLinkStyle = (doc: Document) => {
      let style = doc.querySelector<HTMLStyleElement>('style[data-shelfscape-paper]')
      if (!style) {
        style = doc.createElement('style')
        style.dataset.shelfscapePaper = '1'
        doc.head?.appendChild(style)
      }
      style.textContent = `a { color: ${activeLinkColor} !important; }`
    }
    const applyPaperTheme = (paper: PaperTheme, appTheme: 'light' | 'dark') => {
      activePaper = paper
      const effective = resolvePaperTheme(paper, appTheme)
      const tokens = PAPER_THEME_STYLES[effective]
      activeLinkColor = tokens.link
      rendition.themes.select(tokens.dark ? 'night' : 'default')
      rendition.themes.override('color', tokens.ink, true)
      for (const view of rendition.getContents() as unknown as Contents[]) {
        syncChapterLinkStyle(view.document)
      }
    }
    rendition.themes.default({
      body: {
        color: `${PAPER_THEME_STYLES.paper.ink} !important`,
        background: 'transparent !important',
        'font-family': `${FONT_FAMILIES.serif} !important`,
        'line-height': `${LINE_HEIGHTS.comfortable} !important`,
        'box-sizing': 'border-box !important',
        'touch-action': 'pan-y',
        'overflow-wrap': 'break-word',
      },
      'img, svg, table': { 'max-width': '100% !important', height: 'auto !important' },
      a: { color: `${PAPER_THEME_STYLES.paper.link} !important` },
    })
    // Scoped to the class epub.js puts on the chapter body, since selecting 'default' later does not remove these rules.
    // color-scheme matches the page's, or Chrome paints the frame an opaque white canvas.
    rendition.themes.register('night',{ ':root:has(> body.night)':{ 'color-scheme':'dark' },
      'body.night':{ color:`${PAPER_THEME_STYLES.night.ink} !important`,background:'transparent !important' },
      'body.night *':{ color:'inherit !important' },
      '.night a':{ color:`${PAPER_THEME_STYLES.night.link} !important` } })
    rendition.themes.fontSize('100%')
    const swipeOpts = {
      getWidth: () => element.clientWidth || window.innerWidth || 1,
      canStep: (dir: -1 | 1) => dir > 0 ? !current?.atEnd : !current?.atStart,
      onDrag: (state: { active: boolean; resistedDx: number; progress: number; direction: -1 | 0 | 1; blocked: boolean }) => input.onSwipe?.({
        active: state.active,
        dx: state.resistedDx,
        progress: state.progress,
        direction: state.direction,
        blocked: state.blocked,
      }),
      onStep: (dir: -1 | 1) => {
        (dir > 0 ? rendition.next() : rendition.prev()).catch(input.error)
      },
      onTapCenter: input.onTapCenter,
      signal,
    }
    attachSwipeNavigation(element, swipeOpts)
    rendition.hooks.content.register((chapter: Contents) => {
      syncChapterLinkStyle(chapter.document)
      chapter.document.documentElement.style.touchAction = 'pan-y'
      if (chapter.document.body) chapter.document.body.style.touchAction = 'pan-y'
      chapter.document.addEventListener('keydown', e => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'PageDown' || e.key === 'PageUp') {
          e.preventDefault()
          const forward = e.key === 'ArrowRight' || e.key === 'PageDown'
          ;(forward ? rendition.next() : rendition.prev()).catch(input.error)
        }
      })
      chapter.document.addEventListener('click', e => {
        if (!input.onFootnote) return
        const link = (e.target as Element | null)?.closest?.('a[href*="#"]') as HTMLAnchorElement | null
        if (!link) return
        const href = link.getAttribute('href') ?? ''
        const hashIdx = href.indexOf('#')
        if (hashIdx === -1) return
        const rawId = href.slice(hashIdx + 1)
        if (!rawId) return
        let id = rawId
        try { id = decodeURIComponent(rawId) } catch { /* keep raw */ }
        const noteEl = chapter.document.getElementById(id)
        if (!noteEl) return
        const linkEpubType = link.getAttribute('epub:type') || link.getAttributeNS('http://www.idpf.org/2007/ops', 'type')
        const noteEpubType = noteEl.getAttribute('epub:type') || noteEl.getAttributeNS('http://www.idpf.org/2007/ops', 'type')
        const noteRole = noteEl.getAttribute('role')
        const looksLikeNote =
          isFootnoteTrigger({
            epubType: linkEpubType,
            role: link.getAttribute('role'),
            inSup: Boolean(link.closest('sup')),
            text: link.textContent ?? '',
          }) ||
          Boolean(noteEpubType && /\b(?:footnote|endnote|rearnote|note)\b/i.test(noteEpubType)) ||
          noteRole === 'doc-footnote' ||
          noteRole === 'doc-endnote' ||
          noteEl.tagName === 'ASIDE'
        if (!looksLikeNote) return
        const text = (noteEl.textContent ?? '').replace(/\s+/g, ' ').trim()
        if (!text || text.length >= MAX_FOOTNOTE_CHARS) return
        e.preventDefault()
        e.stopPropagation()
        const linkRect = link.getBoundingClientRect()
        const frameRect = chapter.window.frameElement?.getBoundingClientRect()
        const rect = frameRect
          ? new DOMRect(linkRect.x + frameRect.x, linkRect.y + frameRect.y, linkRect.width, linkRect.height)
          : new DOMRect(linkRect.x, linkRect.y, linkRect.width, linkRect.height)
        input.onFootnote({ label: link.textContent?.trim() || 'Note', text, rect })
      })
      chapter.document.addEventListener('selectionchange',() => { if (chapter.window.getSelection()?.isCollapsed) input.select(false) })
      attachSwipeNavigation(chapter.document, {
        ...swipeOpts,
        getWidth: () => chapter.window.innerWidth || element.clientWidth || 1,
      })
      const frame = chapter.window.frameElement
      frame?.setAttribute('title',chapter.document.title || 'Book chapter')
    })
    rendition.on('selected',() => input.select(true))
    // epub.js keys annotations by cfi and type, so a changed color is removed and added again.
    let painted = new Map<string,Paint & { cfi:string; type:string }>()
    const selection = () => {
      for (const content of rendition.getContents() as unknown as Contents[]) {
        const selected = content.window.getSelection()
        if (selected && !selected.isCollapsed && selected.rangeCount) return { content,selected,range:textRange(selected.getRangeAt(0)) }
      }
    }
    const sections = (book.spine as unknown as { length: number }).length, cfi = new EpubCFI()
    // The last TOC entry in this section whose anchor starts at or before the page.
    // ponytail: assumes TOC and spine hrefs share a directory; resolve both against the package if a book differs.
    function chapter({ index,href,cfi:start }: EpubLocation['start']) {
      const view = (rendition.getContents() as unknown as Contents[]).find(c => c.sectionIndex === index)
      let title = ''
      for (const item of contents) {
        const [path,id] = item.target.split('#')
        if (path !== href) continue
        const anchor = id && view?.document.getElementById(id)
        if (title && !(anchor && view && cfi.compare(view.cfiFromNode(anchor),start) <= 0)) break
        title = item.title
      }
      return title || 'Section ' + (index + 1)
    }
    let current: EpubLocation | undefined
    const relocated = (location: EpubLocation) => {
      if (signal.aborted || !location.start?.cfi) return
      const { start } = location
      current = location; last = { format:'epub',cfi:start.cfi }
      change(last,{ label:'Section ' + (start.index + 1) + ' · ' + start.displayed.page + ' / ' + start.displayed.total,
        first:location.atStart,last:location.atEnd,contents,where:chapter(start),
        progress:book.locations.length() ? book.locations.percentageFromCfi(start.cfi) : (start.index + (start.displayed.page - 1) / start.displayed.total) / sections })
    }
    rendition.on('relocated',relocated)
    rendition.on('displayError',input.error)
    if (input.locations) book.locations.load(input.locations)
    await rendition.display(input.saved?.format === 'epub' ? input.saved.cfi : undefined)
    signal.throwIfAborted()
    // Keep epub.js paginated columns matched to the host size when resizing or rotating between desktop & mobile.
    let resizeTimer = 0
    let lastW = element.clientWidth
    let lastH = element.clientHeight
    const resizeObserver = new ResizeObserver(() => {
      if (signal.aborted) return
      const w = Math.floor(element.clientWidth)
      const h = Math.floor(element.clientHeight)
      if (w <= 0 || h <= 0 || (w === lastW && h === lastH)) return
      lastW = w
      lastH = h
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(() => {
        if (signal.aborted) return
        try { rendition.resize(w, h) } catch { /* ignore if destroyed */ }
      }, 90)
    })
    resizeObserver.observe(element)
    signal.addEventListener('abort', () => {
      window.clearTimeout(resizeTimer)
      resizeObserver.disconnect()
    }, { once: true })
    return {
      step: n => n > 0 ? rendition.next() : rendition.prev(),
      async resizeText(n) {
        const anchor = last?.format === 'epub' && last.cfi
        font = Math.min(180,Math.max(75,font + 10 * n))
        rendition.themes.fontSize(font + '%')
        if (anchor) await rendition.display(anchor)
      },
      async jump(to) { if (typeof to === 'string') await rendition.display(to); else if (to.format === 'epub') await rendition.display(to.cfi) },
      async jumpFraction(targetFraction: number) {
        const clamped = Math.min(1, Math.max(0, targetFraction))
        if (book.locations.length() > 0) {
          const target = book.locations.cfiFromPercentage(clamped)
          if (target) {
            await rendition.display(target)
            return
          }
        }
        const index = Math.min(Math.max(0, sections - 1), Math.floor(clamped * sections))
        await rendition.display(index)
      },
      setTypography(prefs: ReaderTypography) {
        if (prefs.font === activePrefs.font && prefs.spacing === activePrefs.spacing) return
        activePrefs = prefs
        const fontFamily = FONT_FAMILIES[prefs.font]
        const lineHeight = LINE_HEIGHTS[prefs.spacing]
        rendition.themes.override('font-family', fontFamily, true)
        rendition.themes.override('line-height', lineHeight, true)
      },
      setPaperTheme(paper: PaperTheme, resolvedAppTheme: 'light' | 'dark') {
        applyPaperTheme(paper, resolvedAppTheme)
      },
      setLayout(layout: ReaderLayout) {
        if (layout.margin !== activeMargin) {
          activeMargin = layout.margin
          const pad = MARGIN_PADDINGS[layout.margin]
          rendition.themes.override('padding-left', pad, true)
          rendition.themes.override('padding-right', pad, true)
        }
        if (layout.spread !== activeSpread) {
          activeSpread = layout.spread
          rendition.spread(layout.spread ? 'auto' : 'none')
          const w = Math.floor(element.clientWidth)
          const h = Math.floor(element.clientHeight)
          if (w > 0 && h > 0) {
            try { rendition.resize(w, h) } catch { /* ignore if destroyed */ }
          }
        }
      },
      async search(query: string, searchSignal?: AbortSignal): Promise<SearchHit[]> {
        const trimmed = query.trim()
        if (trimmed.length < 2) return []
        const hits: SearchHit[] = []
        const sectionTitle = (index: number, href?: string) => {
          if (href) {
            const match = contents.find(item => item.target.split('#')[0] === href)
            if (match?.title) return match.title
          }
          return 'Section ' + (index + 1)
        }
        for (let n = 0; n < sections && hits.length < MAX_SEARCH_HITS; n++) {
          if (signal.aborted || searchSignal?.aborted) return []
          const section = book.spine.get(n)
          if (!section) continue
          const isDisplayed = (rendition.getContents() as unknown as Contents[]).some(c => c.sectionIndex === n)
          const wasLoaded = Boolean(section.document)
          try {
            if (!wasLoaded) await section.load(book.load.bind(book))
            if (signal.aborted || searchSignal?.aborted) return []
            const where = sectionTitle(n, section.href)
            if (typeof section.find === 'function') {
              const found = section.find(trimmed) as unknown as { cfi?: string; excerpt?: string }[]
              for (const item of found) {
                if (hits.length >= MAX_SEARCH_HITS) break
                if (typeof item?.cfi !== 'string') continue
                hits.push({
                  id: `epub-${n}-${hits.length}`,
                  where,
                  excerpt: extractSnippet(item.excerpt ?? trimmed, trimmed, 110),
                  match: trimmed,
                  location: { format: 'epub', cfi: item.cfi, text: trimmed },
                })
              }
            } else if (section.document?.body) {
              const lowerQuery = trimmed.toLowerCase()
              const walker = section.document.createTreeWalker(section.document.body, NodeFilter.SHOW_TEXT)
              while (hits.length < MAX_SEARCH_HITS && walker.nextNode()) {
                const node = walker.currentNode
                const text = node.textContent ?? ''
                const lower = text.toLowerCase()
                let from = 0
                while (hits.length < MAX_SEARCH_HITS) {
                  const idx = lower.indexOf(lowerQuery, from)
                  if (idx === -1) break
                  const range = section.document.createRange()
                  range.setStart(node, idx)
                  range.setEnd(node, idx + trimmed.length)
                  const matchText = text.slice(idx, idx + trimmed.length)
                  hits.push({
                    id: `epub-${n}-${hits.length}`,
                    where,
                    excerpt: extractSnippet(text, trimmed, 110),
                    match: matchText,
                    location: { format: 'epub', cfi: section.cfiFromRange(range), text: matchText },
                  })
                  from = idx + trimmed.length
                }
              }
            }
          } finally {
            if (!wasLoaded && !isDisplayed) section.unload()
          }
          await new Promise(r => setTimeout(r))
        }
        return signal.aborted || searchSignal?.aborted ? [] : hits
      },
      getVisibleText() {
        try {
          if (current?.start?.cfi && current?.end?.cfi) {
            const from = rendition.getRange(current.start.cfi)
            const to = rendition.getRange(current.end.cfi)
            const range = from.cloneRange()
            range.setEnd(to.endContainer, to.endOffset)
            const text = range.toString().replace(/\s+/g, ' ').trim()
            if (text) return text.slice(0, MAX_VISIBLE_TEXT_CHARS)
          }
        } catch { /* fall back to view body */ }
        const views = rendition.getContents() as unknown as Contents[]
        const fallback = views
          .map(v => v.document.body?.innerText ?? v.document.body?.textContent ?? '')
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
        return fallback.slice(0, MAX_VISIBLE_TEXT_CHARS)
      },
      location(selected) {
        const picked = selected && selection()
        return picked ? { format:'epub',cfi:picked.content.cfiFromRange(picked.range),text:picked.selected.toString().slice(0,512) } : last
      },
      paint(marks) {
        const next = new Map(marks.flatMap(mark => mark.location.format === 'epub' && mark.location.text ? [{ ...mark,cfi:mark.location.cfi,
          type:mark.style === 'bookmark' ? 'underline' : 'highlight' }] : []).map(mark => [mark.type + mark.cfi + mark.style,mark]))
        for (const [id,mark] of painted) if (!next.has(id)) rendition.annotations.remove(mark.cfi,mark.type)
        for (const [id,{ key,cfi,style }] of next) if (!painted.has(id)) {
          if (style === 'bookmark') rendition.annotations.underline(cfi,{ key },undefined,'mark-bookmark')   // drawn by App.module.css
          else if (style === 'resume') rendition.annotations.highlight(cfi,{ key },undefined,'mark-resume',
            { fill:'#e2ad58','fill-opacity':'0.42','mix-blend-mode':'multiply' })
          else rendition.annotations.highlight(cfi,{ key },() => input.activate(key),'mark-' + style,
            { fill:COLORS[style].fill,'fill-opacity':'0.4','mix-blend-mode':'multiply' })
        }
        painted = next
      },
      theme: mode => applyPaperTheme(activePaper, mode),
      visible(at) {
        if (at.format !== 'epub' || !current?.start?.cfi || !current.end?.cfi) return false
        try { return cfi.compare(at.cfi,current.start.cfi) >= 0 && cfi.compare(at.cfi,current.end.cfi) <= 0 } catch { return false }
      },
      excerpt() {
        try {
          const from = rendition.getRange(current!.start.cfi), to = rendition.getRange(current!.end.cfi), range = from.cloneRange()
          range.setEnd(to.endContainer,to.endOffset)
          return range.toString().replace(/\s+/g,' ').trim().slice(0,160)
        } catch { return '' }
      },
      selectionRect() {
        const picked = selection(), frame = picked?.content.window.frameElement?.getBoundingClientRect()
        if (!picked || !frame) return
        const r = picked.range.getBoundingClientRect()
        return new DOMRect(r.x + frame.x,r.y + frame.y,r.width,r.height)
      },
      measure(stop) {
        const run = (async () => {
          if (!book.locations.length()) await book.locations.generate(1000)
          let words = 0
          for (let n = 0; n < sections; n++) {
            stop.throwIfAborted()
            const section = book.spine.get(n)
            await section.load(book.load.bind(book))
            words += countWords(section.document.body?.textContent ?? '')
            section.unload()
            await new Promise(r => setTimeout(r))
          }
          stop.throwIfAborted()
          if (current) relocated(current)
          return { words,locations:book.locations.save() }
        })()
        measuring = run
        return run
      },
    }
  } catch (error) { cleanup(); throw error }
}
