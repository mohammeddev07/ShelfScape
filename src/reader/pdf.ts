import { TextLayer, type RenderTask } from 'pdfjs-dist'
import { loadPdf } from './pdfDocument'
import {
  computeWhiteMargins,
  findTextMatches,
  resolvePaperTheme,
  type Paint,
  type PaperTheme,
  type ReaderAdapter,
  type ReaderInput,
  type ReaderLayout,
  type SearchHit,
} from './adapter'
import type { Location } from '../db'
import { countWords } from '../stats/core'
import { COLORS, findQuote } from '../annotations/core'
import { attachSwipeNavigation } from './swipe'
import './pdf.css'

const MAX_SEARCH_HITS = 80
const MAX_VISIBLE_TEXT_CHARS = 4000

export async function openPdf(input: ReaderInput): Promise<ReaderAdapter> {
  const { element,signal } = input
  const task = loadPdf(await input.file.arrayBuffer())
  let render: RenderTask | undefined, layer: TextLayer | undefined, observer: ResizeObserver | undefined
  let generation = 0, drawing = true, marks: Paint[] = []
  const stop = () => { generation++; render?.cancel(); layer?.cancel(); observer?.disconnect(); void task.destroy() }
  signal.addEventListener('abort',stop,{ once:true })
  if (signal.aborted) { stop(); signal.throwIfAborted() }
  const doc = await task.promise
  const saved = input.saved?.format === 'pdf' ? input.saved : undefined
  let page = Math.min(doc.numPages,Math.max(1,saved?.page || 1)), zoom = 1, fraction = saved?.fraction ?? 0
  let activePaper: PaperTheme = 'auto', autoCropPdf = false, cropScale = 1
  const applyPaperTheme = (paper: PaperTheme, appTheme: 'light' | 'dark') => {
    activePaper = paper
    element.dataset.paper = resolvePaperTheme(paper, appTheme)
  }
  const location = (selected = false): Location => {
    const selection = selected ? window.getSelection() : null
    let anchor = fraction
    if (selection?.rangeCount && !selection.isCollapsed && element.contains(selection.anchorNode)) {
      const range = selection.getRangeAt(0), rect = range.getBoundingClientRect(), before = document.createRange()
      anchor = Math.min(1,Math.max(0,(element.scrollTop + rect.top - element.getBoundingClientRect().top) / Math.max(1,element.scrollHeight)))
      // Same string textNodes() builds: the layer's text nodes in order.
      before.setStart(element.querySelector('.textLayer')!,0); before.setEnd(range.startContainer,range.startOffset)
      return { format:'pdf',page,fraction:anchor,text:selection.toString().slice(0,512),offset:before.toString().length }
    }
    return { format:'pdf',page,fraction:anchor }
  }
  const report = () => input.change(location(),{ label:page + ' / ' + doc.numPages,first:page === 1,last:page === doc.numPages,contents:[],
    progress:(page - 1 + fraction) / doc.numPages,where:'Page ' + page })
  const onScroll = () => { if (!drawing && !signal.aborted) { fraction = element.scrollTop / Math.max(1,element.scrollHeight); report() } }
  element.addEventListener('scroll',onScroll,{ signal })
  // One range per text-layer node the quote covers, so painting gets text boxes only, never span boxes too.
  function rangeFor(quote: string, offset?: number): Range[] {
    const walker = document.createTreeWalker(element.querySelector('.textLayer')!,NodeFilter.SHOW_TEXT)
    const nodes: {node:Node; offset:number}[] = []
    let source = ''
    while (walker.nextNode()) {
      nodes.push({node:walker.currentNode,offset:source.length})
      source += walker.currentNode.textContent || ''
    }
    let start = findQuote(source,quote,offset), end = start + quote.length
    if (start < 0) {
      // A selection's text has line breaks the layer lacks, so match ignoring whitespace.
      const map: number[] = []
      for (let i = 0; i < source.length; i++) if (!/\s/.test(source[i])) map.push(i)
      const bare = quote.replace(/\s+/g,''), at = bare ? findQuote(map.map(i => source[i]).join(''),bare,
        offset === undefined ? undefined : Math.max(0,map.findIndex(i => i >= offset))) : -1
      if (at < 0) return []
      start = map[at]; end = map[at + bare.length - 1] + 1
    }
    return nodes.filter(n => n.offset < end && n.offset + n.node.textContent!.length > start).map(n => {
      const range = document.createRange()
      range.setStart(n.node,Math.max(0,start - n.offset)); range.setEnd(n.node,Math.min(n.node.textContent!.length,end - n.offset))
      return range
    })
  }
  function selectPassage(quote: string, offset?: number) {
    const parts = rangeFor(quote,offset), last = parts.at(-1)
    if (!last) return
    const range = document.createRange()
    range.setStart(parts[0].startContainer,parts[0].startOffset); range.setEnd(last.endContainer,last.endOffset)
    const selection = window.getSelection()
    selection?.removeAllRanges(); selection?.addRange(range)
  }
  function drawMarks() {
    const wrap = element.querySelector('.pdfPage'), inner = wrap?.querySelector<HTMLElement>('.pdfPageInner') ?? wrap
    const layer = wrap?.querySelector('.highlightLayer')
    if (!inner || !layer || drawing) return
    const origin = inner.getBoundingClientRect()
    const invScale = 1 / (cropScale || 1)
    layer.replaceChildren(...marks.flatMap(({ key,location:at,style }) => at.format !== 'pdf' || at.page !== page || !at.text ? [] :
      rangeFor(at.text,at.offset).flatMap(range => [...range.getClientRects()]).filter(r => r.width >= 1).map(r => {
        const mark = document.createElement('div')
        mark.className = 'mark ' + style; mark.dataset.key = key
        if (style !== 'bookmark' && style !== 'resume') mark.style.background = COLORS[style].fill
        Object.assign(mark.style,{
          left:(r.left - origin.left) * invScale + 'px',
          top:(r.top - origin.top) * invScale + 'px',
          width:r.width * invScale + 'px',
          height:r.height * invScale + 'px',
        })
        return mark
      })))
  }
  element.addEventListener('click',e => {
    if (window.getSelection()?.isCollapsed === false) return
    const hit = [...element.querySelectorAll<HTMLElement>('.highlightLayer .mark:not(.bookmark):not(.resume)')].findLast(mark => {
      const r = mark.getBoundingClientRect()
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
    })
    if (hit) input.activate(hit.dataset.key!)
  },{ signal })
  const selected = () => {
    const selection = window.getSelection()
    return selection?.rangeCount && !selection.isCollapsed && element.contains(selection.anchorNode) ? selection.getRangeAt(0) : undefined
  }
  document.addEventListener('selectionchange',() => input.select(!!selected()),{ signal })
  async function draw(target = fraction) {
    const token = ++generation
    render?.cancel(); layer?.cancel(); drawing = true
    const pdfPage = await doc.getPage(page)
    if (token !== generation) return
    const base = pdfPage.getViewport({ scale:1 }), width = Math.min(830,element.clientWidth - 16) * zoom
    const viewport = pdfPage.getViewport({ scale:width / base.width })
    const wrap = document.createElement('div'), inner = document.createElement('div'), canvas = document.createElement('canvas'), text = document.createElement('div'), marked = document.createElement('div')
    wrap.className = 'pdfPage'; wrap.style.width = viewport.width + 'px'; wrap.style.height = viewport.height + 'px'
    wrap.style.setProperty('--total-scale-factor',String(viewport.scale))
    inner.className = 'pdfPageInner'; inner.style.width = viewport.width + 'px'; inner.style.height = viewport.height + 'px'
    const dpr = Math.min(devicePixelRatio,1.65,2300 / Math.max(viewport.width,viewport.height))
    canvas.width = Math.ceil(viewport.width * dpr); canvas.height = Math.ceil(viewport.height * dpr); canvas.setAttribute('aria-hidden','true')
    text.className = 'textLayer'; text.setAttribute('aria-label','Page ' + page)
    marked.className = 'highlightLayer'
    inner.append(canvas,text,marked); wrap.append(inner); element.replaceChildren(wrap)
    cropScale = 1
    render = pdfPage.render({ canvas,viewport,transform:[dpr,0,0,dpr,0,0] })
    layer = new TextLayer({ textContentSource:pdfPage.streamTextContent({ includeMarkedContent:true }),container:text,viewport })
    try {
      await Promise.all([render.promise,layer.render()])
      if (generation !== token || signal.aborted) return
      if (autoCropPdf) {
        let margins = { left: 0, right: 0, top: 0, bottom: 0 }
        try {
          const ctx = canvas.getContext('2d')
          const img = ctx?.getImageData(0, 0, canvas.width, canvas.height)
          if (img) margins = computeWhiteMargins(img.data, canvas.width, canvas.height, 0.14)
        } catch {
          margins = { left: 0.05, right: 0.05, top: 0.04, bottom: 0.04 }
        }
        if (margins.left + margins.right > 0.01 || margins.top + margins.bottom > 0.01) {
          const contentW = Math.max(0.72, 1 - margins.left - margins.right)
          const contentH = Math.max(0.72, 1 - margins.top - margins.bottom)
          cropScale = 1 / contentW
          wrap.style.width = viewport.width + 'px'
          wrap.style.height = viewport.height * contentH * cropScale + 'px'
          inner.style.transform = `scale(${cropScale}) translate(${-margins.left * viewport.width}px, ${-margins.top * viewport.height}px)`
        }
      }
      if (!text.textContent?.trim()) {
        canvas.removeAttribute('aria-hidden'); canvas.setAttribute('role','img'); canvas.setAttribute('aria-label','Scanned page ' + page)
      } else {
        const tree = await pdfPage.getStructTree()
        if (generation !== token) return
        // Expose logical headings and image descriptions on tagged content.
        const annotate = (node: NonNullable<typeof tree> & { alt?: string }, role = '', alt = '') => {
          const kind = node.role || role
          for (const child of node.children) {
            if ('children' in child) annotate(child,kind,node.alt || alt)
            else if (child.id) {
              const part = text.querySelector('#' + CSS.escape(child.id))
              if (part && /^H[1-6]$/.test(kind)) { part.setAttribute('role','heading'); part.setAttribute('aria-level',kind.slice(1)) }
              if (part && (alt || node.alt)) part.setAttribute('aria-label',node.alt || alt)
            }
          }
        }
        if (tree) annotate(tree)
      }
      element.scrollTop = target * element.scrollHeight
      fraction = element.scrollTop / Math.max(1,element.scrollHeight)
      drawing = false; drawMarks(); report()
    } catch (error) { if (generation === token && !signal.aborted) throw error }
    finally { if (generation === token) pdfPage.cleanup() }
  }
  await draw()
  attachSwipeNavigation(element, {
    getWidth: () => element.clientWidth || 1,
    canStep: dir => dir > 0 ? page < doc.numPages : page > 1,
    shouldHandle: dir => {
      if (zoom <= 1.05) return true
      const maxScroll = element.scrollWidth - element.clientWidth
      if (maxScroll <= 2) return true
      return dir > 0 ? element.scrollLeft >= maxScroll - 2 : element.scrollLeft <= 2
    },
    onDrag: state => input.onSwipe?.({
      active: state.active,
      dx: state.resistedDx,
      progress: state.progress,
      direction: state.direction,
      blocked: state.blocked,
    }),
    onStep: dir => {
      const next = Math.min(doc.numPages, Math.max(1, page + dir))
      if (next !== page) {
        page = next
        draw(0).catch(input.error)
      }
    },
    onTapCenter: input.onTapCenter,
    signal,
  })
  let width = element.clientWidth
  observer = new ResizeObserver(() => { if (width !== element.clientWidth) { width = element.clientWidth; draw().catch(input.error) } })
  observer.observe(element)
  return {
    async step(n) { page = Math.min(doc.numPages,Math.max(1,page+n)); await draw(0) },
    async resizeText(n) { zoom = Math.min(2.5,Math.max(.65,zoom + n * .15)); await draw() },
    async jump(to) {
      if (typeof to === 'string') { page = Math.min(doc.numPages,Math.max(1,Number(to) || 1)); await draw(0) }
      else if (to.format === 'pdf') { page = Math.min(doc.numPages,Math.max(1,to.page)); await draw(to.fraction); if (to.text) selectPassage(to.text,to.offset) }
    },
    async jumpFraction(targetFraction: number) {
      const clamped = Math.min(1, Math.max(0, targetFraction))
      page = Math.min(doc.numPages, Math.max(1, Math.round(clamped * (doc.numPages - 1)) + 1))
      await draw(0)
    },
    location,
    paint(next) { marks = next; drawMarks() },
    selectionRect: () => selected()?.getBoundingClientRect(),
    theme: mode => applyPaperTheme(activePaper, mode),
    setPaperTheme(paper: PaperTheme, resolvedAppTheme: 'light' | 'dark') {
      applyPaperTheme(paper, resolvedAppTheme)
    },
    setLayout(layout: ReaderLayout) {
      if (layout.autoCropPdf !== autoCropPdf) {
        autoCropPdf = layout.autoCropPdf
        draw().catch(input.error)
      }
    },
    async search(query: string, searchSignal?: AbortSignal): Promise<SearchHit[]> {
      const trimmed = query.trim()
      if (trimmed.length < 2) return []
      const hits: SearchHit[] = []
      for (let n = 1; n <= doc.numPages && hits.length < MAX_SEARCH_HITS; n++) {
        if (signal.aborted || searchSignal?.aborted) return []
        const pdfPage = await doc.getPage(n)
        try {
          const textContent = await pdfPage.getTextContent()
          if (signal.aborted || searchSignal?.aborted) return []
          const pageText = textContent.items
            .map(item => ('str' in item ? item.str : ''))
            .join(' ')
          const matches = findTextMatches(pageText, trimmed, MAX_SEARCH_HITS - hits.length, 110)
          for (const m of matches) {
            hits.push({
              id: `pdf-${n}-${hits.length}`,
              where: 'Page ' + n,
              excerpt: m.excerpt,
              match: m.match,
              location: { format: 'pdf', page: n, fraction: 0, text: m.match },
            })
          }
        } finally {
          pdfPage.cleanup()
        }
        await new Promise(r => setTimeout(r))
      }
      return signal.aborted || searchSignal?.aborted ? [] : hits
    },
    getVisibleText() {
      const box = element.getBoundingClientRect()
      const spans = [...element.querySelectorAll<HTMLElement>('.textLayer span')]
      const inView = spans.filter(span => {
        const r = span.getBoundingClientRect()
        return r.bottom > box.top && r.top < box.bottom
      })
      const source = inView.length ? inView : spans
      return source
        .map(span => span.textContent ?? '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_VISIBLE_TEXT_CHARS)
    },
    visible: at => at.format === 'pdf' && at.page === page,
    excerpt() {
      // From the first line still in view, so a page bookmarked halfway down shows what was on screen.
      const top = element.getBoundingClientRect().top, spans = [...element.querySelectorAll<HTMLElement>('.textLayer span')]
      const from = Math.max(0,spans.findIndex(span => span.getBoundingClientRect().bottom > top))
      return spans.slice(from).map(span => span.textContent).join(' ').replace(/\s+/g,' ').trim().slice(0,160)
    },
    async measure(stop) {
      let words = 0
      for (let n = 1; n <= doc.numPages; n++) {
        stop.throwIfAborted()
        const pdfPage = await doc.getPage(n)
        for (const item of (await pdfPage.getTextContent()).items) if ('str' in item) words += countWords(item.str)
        pdfPage.cleanup()
        await new Promise(r => setTimeout(r))
      }
      return { words }
    },
  }
}
