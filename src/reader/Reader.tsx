import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowsInSimpleIcon,
  ArrowsOutSimpleIcon,
  ArrowUUpLeftIcon,
  BookmarksSimpleIcon,
  BookmarkSimpleIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ColumnsIcon,
  CropIcon,
  DotsThreeIcon,
  HighlighterIcon,
  MagnifyingGlassIcon,
  MinusIcon,
  NotePencilIcon,
  PlusIcon,
  RulerIcon,
  SpeakerHighIcon,
  TagIcon,
  TextAaIcon,
  XIcon,
} from '@phosphor-icons/react'
import { liveQuery } from 'dexie'
import {
  db,
  original,
  errorMessage,
  type Annotation,
  type Book,
  type Bookmark,
  type BookmarkCategory,
  type HighlightColor,
  type Location,
  type Progress,
  type Session,
} from '../db'
import { BOOKMARK_CATEGORIES, sameSpot, sortBookmarks } from '../annotations/core'
import {
  resolvePaperTheme,
  type FootnotePopup,
  type ReaderAdapter,
  type ReaderLayout,
  type ReaderStatus,
  type ReaderTypography,
  type SwipeFeedback,
} from './adapter'
import {
  FONT_OPTIONS,
  MARGIN_OPTIONS,
  PAPER_SWATCHES,
  SPACING_OPTIONS,
  loadReaderAppearance,
  loadReaderLayout,
  loadReaderPrefs,
  saveReaderAppearance,
  saveReaderLayout,
  saveReaderPrefs,
  type ReaderAppearance,
} from './config'
import { copyText } from '../storage'
import {
  DaySegments,
  FINISHED_AT,
  MIN_SESSION_MS,
  ProgressTrail,
  ReadingClock,
  summarize,
} from '../stats/core'
import {
  estimateRemainingMinutes,
  formatCitation,
  formatMinutesLeft,
  getDailyGoalMinutes,
  todayReadingMinutes,
} from './pace'
import { isTtsSupported } from './tts'
import DefinePopover from './DefinePopover'
import TtsBar from './TtsBar'
import SearchPanel from './SearchPanel'
import ReadingRuler from './ReadingRuler'
import RecapCard from './RecapCard'
import Toolbar from '../annotations/Toolbar'
import NotesPanel from '../annotations/NotesPanel'
import { useResolvedTheme } from '../theme'
import {
  CheckmarkDraw,
  Odometer,
  OriginMenu,
  SkeletonReveal,
  ThemeToggle,
  useToast,
  VelocityTilt,
} from '../ui'
import styles from '../App.module.css'
import r from './reader.module.css'

function getFootnoteStyle(rect: DOMRect): React.CSSProperties {
  if (typeof window === 'undefined') return { top: 80, left: 16 }
  const margin = 12
  const vw = window.innerWidth
  const vh = window.innerHeight
  const width = Math.min(340, vw - margin * 2)
  const estHeight = 180
  const centerX = rect.left + rect.width / 2
  const left = Math.max(margin, Math.min(vw - width - margin, centerX - width / 2))
  const spaceBelow = vh - rect.bottom
  const placeAbove = spaceBelow < estHeight && rect.top > estHeight
  const top = placeAbove
    ? Math.max(margin, rect.top - estHeight - 10)
    : Math.min(vh - estHeight - margin, rect.bottom + 10)
  return { top: Math.max(margin, top), left }
}

const GOAL_RING_R = 6
const GOAL_RING_C = 2 * Math.PI * GOAL_RING_R
const RECAP_STALE_MS = 5 * 60_000

const percent = (progress: number) => Math.round(progress * 100) + '%'

export default function Reader({ book, back }: { book: Book; back: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const adapter = useRef<ReaderAdapter | null>(null)
  const selectedPassage = useRef<Location | undefined>(undefined)
  const reading = useRef<ReadingClock | null>(null)
  const jumping = useRef(false)
  const backButton = useRef<HTMLButtonElement>(null)
  const notesButton = useRef<HTMLButtonElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const labelButton = useRef<HTMLButtonElement>(null)
  const pressed = useRef(0)

  const toast = useToast()
  const [status, setStatus] = useState<ReaderStatus>()
  const [ready, setReady] = useState(false)
  const [opened, setOpened] = useState<ReaderAdapter>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [marks, setMarks] = useState<Bookmark[]>([])
  const [menu, setMenu] = useState(false)
  const [page, setPage] = useState('')
  const [list, setList] = useState<Annotation[]>([])
  const [picked, setPicked] = useState<DOMRect>()
  const [panel, setPanel] = useState(false)
  const [editing, setEditing] = useState<number>()
  const [view, setView] = useState<'highlights' | 'bookmarks'>('highlights')

  // Enhanced reader UI state
  const [prefs, setPrefs] = useState<ReaderTypography>(loadReaderPrefs)
  const [appearance, setAppearance] = useState<ReaderAppearance>(loadReaderAppearance)
  const [layout, setLayout] = useState<ReaderLayout>(loadReaderLayout)
  const [searchOpen, setSearchOpen] = useState(false)
  const [ruler, setRuler] = useState(false)
  const [ttsOpen, setTtsOpen] = useState(false)
  const [defineTarget, setDefineTarget] = useState<{
    text: string
    rect?: DOMRect
    where?: string
  } | null>(null)
  const [footnote, setFootnote] = useState<FootnotePopup | null>(null)
  const [footerMode, setFooterMode] = useState<'page' | 'time' | 'goal'>('page')
  const [bookProgress, setBookProgress] = useState<Progress>()
  const [allSessions, setAllSessions] = useState<Session[]>([])
  const [allProgress, setAllProgress] = useState<Progress[]>([])
  const [paceNow, setPaceNow] = useState(() => Date.now())
  const [initialProgress, setInitialProgress] = useState<{
    progress: Progress
    openedAt: number
  } | null>(null)
  const [recapDismissed, setRecapDismissed] = useState(false)
  const [swipe, setSwipe] = useState<SwipeFeedback | null>(null)
  const [immersive, setImmersive] = useState(false)
  const [scrubbing, setScrubbing] = useState<number | null>(null)
  const [markPulse, setMarkPulse] = useState(false)
  const [labelOpen, setLabelOpen] = useState(false)
  const [labelDraft, setLabelDraft] = useState('')
  const [noteDraft, setNoteDraft] = useState('')
  const [catDraft, setCatDraft] = useState<BookmarkCategory>('page')
  const [labelSaved, setLabelSaved] = useState(false)
  const [returnSpot, setReturnSpot] = useState<{ location: Location; where: string } | null>(null)
  const [resumeSpot, setResumeSpot] = useState<{ location: Location; excerpt: string } | null>(null)
  const pinnedStopSpot = useRef<Location | undefined>(undefined)

  const footnoteRef = useRef<HTMLDivElement>(null)
  const pulseTimer = useRef(0)
  const labelSavedTimer = useRef(0)

  const triggerMarkPulse = () => {
    window.clearTimeout(pulseTimer.current)
    setMarkPulse(true)
    pulseTimer.current = window.setTimeout(() => setMarkPulse(false), 1100)
  }

  useEffect(() => () => {
    window.clearTimeout(pulseTimer.current)
    window.clearTimeout(labelSavedTimer.current)
  }, [])

  const edit = (id?: number) => {
    if (id) {
      setEditing(id)
      setView('highlights')
      setMenu(false)
      setLabelOpen(false)
      setPanel(true)
    }
  }
  const closePanel = () => {
    setPanel(false)
    notesButton.current?.focus()
  }
  const closeMenu = (refocus = false) => {
    setMenu(false)
    if (refocus) menuButton.current?.focus()
  }
  const closeLabelMenu = (refocus = false) => {
    setLabelOpen(false)
    if (refocus) labelButton.current?.focus()
  }

  useEffect(() => {
    const sub = liveQuery(() => db.annotations.where({ book: book.id }).toArray()).subscribe({
      next: setList,
      error: (e) => setError(errorMessage(e)),
    })
    const markSub = liveQuery(() => db.marks.where('book').equals(book.id).toArray()).subscribe({
      next: setMarks,
      error: (e) => setError(errorMessage(e)),
    })
    const progSub = liveQuery(() => db.progress.get(book.id)).subscribe({
      next: setBookProgress,
      error: () => {},
    })
    const sessSub = liveQuery(() => db.sessions.toArray()).subscribe({
      next: (rows) => {
        setAllSessions(rows)
        setPaceNow(Date.now())
      },
      error: () => {},
    })
    const allProgSub = liveQuery(() => db.progress.toArray()).subscribe({
      next: setAllProgress,
      error: () => {},
    })
    return () => {
      sub.unsubscribe()
      markSub.unsubscribe()
      progSub.unsubscribe()
      sessSub.unsubscribe()
      allProgSub.unsubscribe()
    }
  }, [book])

  // Cmd/Ctrl+F opens in-book search while in Reader
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        if (!ready) return
        setMenu(false)
        setLabelOpen(false)
        setPanel(false)
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [ready])

  // Close footnote popover on outside click
  useEffect(() => {
    if (!footnote) return
    const onPointerDown = (e: PointerEvent) => {
      const node = footnoteRef.current
      if (node && !node.contains(e.target as Node)) {
        setFootnote(null)
      }
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [footnote])

  useEffect(() => {
    backButton.current?.focus()
    const controller = new AbortController()
    let pending: Location | undefined
    let timer = 0
    let fraction = 0
    let end = false
    const fail = (e: unknown) => {
      if (!controller.signal.aborted) setError(errorMessage(e))
    }
    // Read-modify-write in one transaction so progress saves and the measurement never overwrite each other.
    const progress = (patch: (p?: Progress) => Partial<Progress>) =>
      db.transaction('rw', db.progress, async () => {
        const p = await db.progress.get(book.id)
        await db.progress.put({ fraction: 0, ...p, ...patch(p), id: book.id, updated: Date.now() })
      })
    const openedAt = Date.now()
    const clock = new ReadingClock(openedAt)
    const days = new DaySegments(openedAt)
    let trail: ProgressTrail | undefined
    let session: number | undefined
    let saving = Promise.resolve()
    let here = ''
    reading.current = clock
    // Saves are chained so the first put's id is known before the next one, keeping one row per visit and day.
    const record = () => {
      if (!trail) return
      const { fresh, row } = days.next(Date.now(), clock.active, trail)
      // Reset inside the chain so a put still in flight cannot hand the old day's id to the new row.
      if (fresh)
        saving = saving.then(() => {
          session = undefined
        })
      if (row.active < MIN_SESSION_MS) return
      const full = { book: book.id, ...row }
      saving = saving
        .then(async () => {
          session = await db.sessions.put(session ? { ...full, id: session } : full)
        })
        .catch(fail)
    }
    const flush = () => {
      window.clearTimeout(timer)
      record()
      const location = pinnedStopSpot.current ?? pending
      if (!location) return
      pending = undefined
      db.positions.put({ id: book.id, location }).catch(fail)
      progress((p) => ({
        fraction,
        finished: p?.finished ?? (fraction >= FINISHED_AT || end ? Date.now() : undefined),
      })).catch(fail)
    }
    const hide = () => {
      if (document.hidden) {
        clock.pause(Date.now())
        flush()
      } else clock.touch(Date.now())
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', flush)
    async function start() {
      const [file, saved, known, bookMarks] = await Promise.all([
        original(book),
        db.positions.get(book.id),
        db.progress.get(book.id),
        db.marks.where('book').equals(book.id).toArray(),
      ])
      controller.signal.throwIfAborted()
      setRecapDismissed(false)
      setInitialProgress(known ? { progress: known, openedAt } : null)
      pinnedStopSpot.current = undefined
      // If the user bookmarked a specific sentence to stop at, resume right there and spotlight it.
      const savedPassage = saved?.location.text
        ? saved.location
        : [...bookMarks]
            .filter((m) => m.location.text)
            .sort((a, b) => b.created - a.created)
            .find((m) =>
              saved?.location
                ? m.location.format === 'pdf' && saved.location.format === 'pdf'
                  ? m.location.page === saved.location.page
                  : false
                : true,
            )?.location
      const initialLocation = savedPassage ?? saved?.location
      setResumeSpot(
        savedPassage?.text
          ? { location: savedPassage, excerpt: savedPassage.text.replace(/\s+/g, ' ').trim().slice(0, 90) }
          : null,
      )
      const open =
        book.format === 'epub'
          ? (await import('./epub')).openEpub
          : (await import('./pdf')).openPdf
      controller.signal.throwIfAborted()
      const reader = await open({
        file,
        element: host.current!,
        saved: initialLocation,
        locations: known?.locations,
        signal: controller.signal,
        error: fail,
        onSwipe(feedback) {
          if (controller.signal.aborted) return
          setSwipe(feedback.active ? feedback : null)
        },
        onTapCenter() {
          if (controller.signal.aborted) return
          setImmersive((v) => !v)
        },
        onFootnote(note) {
          if (controller.signal.aborted) return
          setFootnote(note)
        },
        // Keep the passage too: on touch, tapping the toolbar can clear the selection before the click lands.
        // A selection cleared any other way is forgotten, so keyboard actions never reach a stale passage.
        select(active) {
          if (active) selectedPassage.current = adapter.current?.location(true)
          else if (Date.now() - pressed.current > 1000) selectedPassage.current = undefined
          if (!active && Date.now() - pressed.current <= 350) return
          setPicked(active ? adapter.current?.selectionRect() : undefined)
        },
        activate(key) {
          if (!key.startsWith('bookmark')) edit(Number(key))
        },
        change(location, state) {
          if (controller.signal.aborted) return
          pending = location
          fraction = state.progress
          end = state.last
          // A re-report of the same spot (EPUB progress after measuring) is neither reading nor movement: re-baseline only.
          const key = JSON.stringify(location)
          if (key === here) trail?.jump(fraction)
          else {
            here = key
            pinnedStopSpot.current = undefined
            clock.touch(Date.now())
            selectedPassage.current = undefined
            if (!trail) trail = new ProgressTrail(fraction)
            else if (jumping.current) trail.jump(fraction)
            else trail.move(fraction)
          }
          jumping.current = false
          // Scrolling reports continuously; re-render only when something shown changes.
          setStatus((old) =>
            old &&
            old.label === state.label &&
            old.first === state.first &&
            old.last === state.last &&
            old.where === state.where &&
            percent(old.progress) === percent(state.progress)
              ? old
              : state,
          )
          window.clearTimeout(timer)
          timer = window.setTimeout(flush, 250)
        },
      })
      controller.signal.throwIfAborted()
      adapter.current = reader
      setOpened(reader)
      setReady(true)
      // Best effort: a book that reads fine but cannot be measured shows no error, and words stay unset so a later open retries.
      if (known?.words === undefined)
        reader
          .measure(controller.signal)
          .then((measured) => {
            controller.signal.throwIfAborted()
            return progress(() => measured)
          })
          .catch(() => {})
    }
    start().catch(fail)
    return () => {
      flush()
      controller.abort()
      adapter.current = null
      reading.current = null
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', flush)
    }
  }, [book, retry])

  const run = (promise?: Promise<unknown>) => {
    promise?.catch((e) => setError(errorMessage(e)))
  }

  // Jumps and reflows move the position without reading, so the next change is not forward progress.
  // The flag clears on the change the adapter reports; a rejected call reports none, so clear it there too.
  // Not in finally: epub.js emits relocated a frame after display() resolves.
  const leap = (act: (reader: ReaderAdapter) => Promise<void>) => {
    const reader = adapter.current
    if (!reader) return
    jumping.current = true
    run(
      act(reader).catch((e) => {
        jumping.current = false
        throw e
      }),
    )
  }
  const jump = (to: Location | string) => leap((reader) => reader.jump(to))
  const jumpWithReturn = (to: Location) => {
    const currentLoc = adapter.current?.location()
    if (currentLoc && status) {
      setReturnSpot({ location: { ...currentLoc, text: undefined }, where: status.where })
    }
    jump(to)
  }
  const jumpBack = () => {
    if (!returnSpot) return
    const dest = returnSpot.location
    setReturnSpot(null)
    jump(dest)
  }
  const resize = (n: number) => leap((reader) => reader.resizeText(n))
  const touch = () => reading.current?.touch(Date.now())

  const night = useResolvedTheme()
  const effectivePaper = resolvePaperTheme(appearance.paperTheme, night)

  useEffect(() => {
    saveReaderAppearance(appearance)
  }, [appearance])

  useEffect(() => {
    if (!ready) return
    adapter.current?.theme(night)
    adapter.current?.setPaperTheme?.(appearance.paperTheme, night)
  }, [ready, night, appearance.paperTheme])

  // Persist and apply typography preferences
  useEffect(() => {
    saveReaderPrefs(prefs)
    if (ready) adapter.current?.setTypography?.(prefs)
  }, [ready, prefs])

  // Persist and apply layout preferences (margins, spread, auto-crop PDF)
  useEffect(() => {
    saveReaderLayout(layout)
    if (ready) adapter.current?.setLayout?.(layout)
  }, [ready, layout])

  useEffect(() => {
    if (ready)
      adapter.current?.paint([
        ...list.map((a) => ({ key: String(a.id), location: a.location, style: a.color })),
        ...marks
          .filter((m) => m.location.text)
          .map((m) => ({
            key: 'bookmark:' + m.id,
            location: m.location,
            style: 'bookmark' as const,
          })),
        ...(resumeSpot ? [{ key: 'resume', location: resumeSpot.location, style: 'resume' as const }] : []),
      ])
  }, [ready, list, marks, resumeSpot])

  const clearSelection = () => {
    getSelection()?.removeAllRanges()
    host.current
      ?.querySelectorAll('iframe')
      .forEach((f) => f.contentWindow?.getSelection()?.removeAllRanges())
    selectedPassage.current = undefined
    setPicked(undefined)
  }

  const stepPage = (dir: number) => {
    setRecapDismissed(true)
    setResumeSpot(null)
    pinnedStopSpot.current = undefined
    run(adapter.current?.step(dir))
  }

  const handleDefine = () => {
    const text = (
      adapter.current?.location(true)?.text ||
      selectedPassage.current?.text ||
      ''
    ).trim()
    if (!text) return
    setDefineTarget({ text, rect: picked, where: status?.where })
    setPicked(undefined)
  }

  const handleCopyCitation = async () => {
    const text = (
      adapter.current?.location(true)?.text ||
      selectedPassage.current?.text ||
      ''
    ).trim()
    if (!text) return
    const citation = formatCitation(text, book, status?.where)
    await copyText(citation)
    clearSelection()
    toast.push({ message: 'Citation copied', tone: 'success' })
  }

  const highlight = async (color: HighlightColor) => {
    const location = [adapter.current?.location(true), selectedPassage.current].find((l) => l?.text)
    if (!location || !status) {
      toast.push({ message: 'Select text to highlight it.', tone: 'neutral' })
      return
    }
    const now = Date.now()
    const id = await db.annotations.add({
      book: book.id,
      location,
      color,
      note: '',
      where: status.where,
      order: status.progress,
      created: now,
      updated: now,
    })
    clearSelection()
    toast.push({
      message: 'Highlight saved',
      tone: 'success',
      action: {
        label: 'Undo',
        onClick: () => {
          void db.annotations.delete(id).catch((e) => setError(errorMessage(e)))
        },
      },
    })
    return id
  }

  // Page bookmarks (no passage) on the page now shown; status is in the deps of every render that moves the page.
  const onPage = opened && status ? marks.filter((m) => !m.location.text && opened.visible(m.location)) : []
  const activePageMark = onPage[0]

  const saveBookmark = async (location: Location, category: BookmarkCategory = 'page') => {
    if (!status || marks.some((m) => sameSpot(m.location, location))) return undefined
    const id = await db.marks.add({
      book: book.id,
      location,
      where: status.where,
      order: status.progress,
      created: Date.now(),
      category,
      excerpt: location.text?.replace(/\s+/g, ' ').trim().slice(0, 160) || adapter.current?.excerpt() || '',
    })
    return id
  }

  // The header ribbon / quick FAB: one tap marks the page, a second tap removes it.
  const togglePage = async () => {
    const location = adapter.current?.location()
    if (onPage.length) {
      const removed = [...onPage]
      setLabelOpen(false)
      await db.marks.bulkDelete(removed.map((m) => m.id!))
      toast.push({
        message: 'Bookmark removed.',
        tone: 'neutral',
        action: {
          label: 'Undo',
          onClick: () => {
            void db.marks
              .bulkAdd(removed.map(({ id: _id, ...rest }) => rest))
              .catch((e) => setError(errorMessage(e)))
          },
        },
      })
    } else if (location) {
      const id = await saveBookmark({ ...location, text: undefined }, 'page')
      if (id !== undefined) {
        triggerMarkPulse()
        toast.push({
          message: 'Page bookmarked.',
          tone: 'success',
          action: {
            label: 'Undo',
            onClick: () => {
              void db.marks.delete(id).catch((e) => setError(errorMessage(e)))
            },
          },
        })
      }
    }
  }

  const bookmarkPassage = async () => {
    const now = adapter.current?.location(true)
    const location = now?.text ? now : (selectedPassage.current ?? now)
    if (!location) return
    const id = await saveBookmark(location, location.text ? 'quote' : 'page')
    if (id === undefined) {
      toast.push({ message: 'Already bookmarked', tone: 'neutral' })
      return
    }
    if (location.text) {
      pinnedStopSpot.current = location
      void db.positions.put({ id: book.id, location }).catch(() => {})
      getSelection()?.removeAllRanges()
      host.current?.querySelectorAll('iframe').forEach((f) => f.contentWindow?.getSelection()?.removeAllRanges())
      selectedPassage.current = undefined
      setPicked(undefined)
    }
    triggerMarkPulse()
    toast.push({
      message: location.text ? 'Passage bookmarked — you will resume here.' : 'Reading position bookmarked.',
      tone: 'success',
      action: {
        label: 'Undo',
        onClick: () => {
          pinnedStopSpot.current = undefined
          void db.marks.delete(id).catch((e) => setError(errorMessage(e)))
        },
      },
    })
  }

  const openLabelPopover = () => {
    if (!activePageMark) return
    setMenu(false)
    setPanel(false)
    setLabelDraft(activePageMark.label ?? '')
    setNoteDraft(activePageMark.note ?? '')
    setCatDraft(activePageMark.category ?? 'page')
    setLabelSaved(false)
    setLabelOpen((open) => !open)
  }

  const saveLabelPopover = async () => {
    if (!activePageMark?.id) return
    await db.marks.update(activePageMark.id, {
      label: labelDraft.trim() || undefined,
      note: noteDraft.trim() || undefined,
      category: catDraft,
    })
    setLabelSaved(true)
    window.clearTimeout(labelSavedTimer.current)
    labelSavedTimer.current = window.setTimeout(() => {
      setLabelSaved(false)
      setLabelOpen(false)
    }, 650)
    toast.push({ message: 'Bookmark updated', tone: 'success' })
  }

  const sortedMarks = sortBookmarks(marks)
  const stepBookmark = (dir: -1 | 1) => {
    if (!sortedMarks.length || !status) return
    const cur = status.progress
    const target =
      dir > 0
        ? sortedMarks.find((m) => m.order > cur + 0.002) ?? sortedMarks[0]
        : [...sortedMarks].reverse().find((m) => m.order < cur - 0.002) ?? sortedMarks.at(-1)
    if (target) jumpWithReturn(target.location)
  }

  const openPanel = (next: 'highlights' | 'bookmarks') => {
    setEditing(undefined)
    setView(next)
    setMenu(false)
    setLabelOpen(false)
    setPanel(true)
  }

  const commitScrub = (val: number) => {
    setScrubbing(null)
    if (!adapter.current?.jumpFraction) return
    leap((reader) => reader.jumpFraction?.(val / 1000) ?? Promise.resolve())
  }

  const displayFraction = scrubbing !== null ? scrubbing / 1000 : (status?.progress ?? 0)
  const displayPercent = Math.round(displayFraction * 100)
  const canScrub = ready && !!opened?.jumpFraction

  const wpm = useMemo(
    () => summarize(allSessions, allProgress, paceNow).wpm,
    [allSessions, allProgress, paceNow],
  )
  const minsLeft = estimateRemainingMinutes(bookProgress?.words, displayFraction, wpm)
  const todayMins = todayReadingMinutes(allSessions, paceNow)
  const dailyGoal = getDailyGoalMinutes()
  const goalRatio = Math.min(1, Math.max(0, todayMins / Math.max(1, dailyGoal)))

  const lastBookmark = useMemo(
    () => (marks.length ? [...marks].sort((a, b) => b.created - a.created)[0] : undefined),
    [marks],
  )
  const lastHighlight = useMemo(
    () => (list.length ? [...list].sort((a, b) => b.created - a.created)[0] : undefined),
    [list],
  )
  const showRecap = Boolean(
    ready &&
      !recapDismissed &&
      initialProgress &&
      initialProgress.progress.fraction > 0.01 &&
      initialProgress.progress.fraction < 0.98 &&
      initialProgress.openedAt - initialProgress.progress.updated > RECAP_STALE_MS,
  )

  const cycleFooterMode = () => {
    setFooterMode((mode) => (mode === 'page' ? 'time' : mode === 'time' ? 'goal' : 'page'))
  }

  const footerReadout = status
    ? footerMode === 'time'
      ? minsLeft !== null
        ? formatMinutesLeft(minsLeft)
        : percent(displayFraction)
      : footerMode === 'goal'
        ? `Today ${Math.round(todayMins)} / ${dailyGoal} min`
        : `${status.label} · ${percent(displayFraction)}`
    : error
      ? 'Unable to open'
      : 'Opening…'

  const swipeStyle = swipe?.active
    ? { transform: `translateX(${(swipe.dx * 0.45).toFixed(1)}px)` }
    : undefined

  const leftSwipeVisible = Boolean(swipe?.active && (swipe.direction === -1 || swipe.dx > 4))
  const rightSwipeVisible = Boolean(swipe?.active && (swipe.direction === 1 || swipe.dx < -4))

  return (
    <main
      className={
        immersive
          ? `${styles.reader} ${r.readerRoot} ${r.readerImmersive}`
          : `${styles.reader} ${r.readerRoot}`
      }
      data-paper={effectivePaper}
      onPointerDownCapture={(e) => {
        if ((e.target as Element).closest('[role=toolbar],[role=menu]')) pressed.current = Date.now()
      }}
      onPointerDown={touch}
      onWheel={touch}
      onKeyDown={(e) => {
        touch()
        if (e.key === 'Escape') {
          if (footnote) setFootnote(null)
          else if (defineTarget) setDefineTarget(null)
          else if (searchOpen) setSearchOpen(false)
          else if (ttsOpen) setTtsOpen(false)
          else if (menu) closeMenu(true)
          else if (labelOpen) closeLabelMenu(true)
          else if (panel) closePanel()
          else if (immersive) setImmersive(false)
          else back()
          return
        }
        const target = e.target as HTMLElement | null
        if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault()
          stepPage(-1)
        } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          e.preventDefault()
          stepPage(1)
        }
      }}
    >
      {appearance.dimmer > 0 && (
        <div
          className={r.dimmer}
          style={{ opacity: appearance.dimmer }}
          aria-hidden="true"
        />
      )}
      <header className={`${styles.readerHeader} ${r.headerWrap}`}>
        <button ref={backButton} className={styles.ghost} onClick={back}>
          <CaretLeftIcon size={18} aria-hidden="true" />
          Library
        </button>
        <h1>{book.title}</h1>
        <div className={r.headerActions}>
          <button
            className={styles.icon}
            title="Search in book"
            aria-label="Search in book"
            aria-expanded={searchOpen}
            disabled={!ready}
            onClick={() => {
              setMenu(false)
              setLabelOpen(false)
              setPanel(false)
              setSearchOpen((v) => !v)
            }}
          >
            <MagnifyingGlassIcon size={20} aria-hidden="true" />
          </button>
          {activePageMark && (
            <button
              ref={labelButton}
              className={`${styles.icon} ${r.markActive}`}
              title="Label bookmark"
              aria-label="Label bookmark"
              aria-expanded={labelOpen}
              onClick={openLabelPopover}
            >
              <TagIcon size={19} weight={activePageMark.label ? 'fill' : 'regular'} aria-hidden="true" />
            </button>
          )}
          <button
            className={`${styles.icon} ${onPage.length ? r.markActive : ''}`}
            title={onPage.length ? 'Remove page bookmark' : 'Bookmark page'}
            aria-label="Bookmark page"
            aria-pressed={onPage.length > 0}
            disabled={!ready}
            onClick={() => run(togglePage())}
          >
            {markPulse ? (
              <CheckmarkDraw size={20} className={r.markPulse} />
            ) : (
              <BookmarkSimpleIcon
                size={20}
                weight={onPage.length ? 'fill' : 'regular'}
                aria-hidden="true"
              />
            )}
          </button>
          <button
            ref={notesButton}
            className={`${styles.icon} ${r.notesBtnWrap}`}
            title="Notes & highlights"
            aria-label="Notes & highlights"
            aria-expanded={panel}
            onClick={() => {
              setEditing(undefined)
              setMenu(false)
              setLabelOpen(false)
              setPanel(!panel)
            }}
          >
            <NotePencilIcon size={20} aria-hidden="true" />
            {list.length + marks.length > 0 && (
              <span className={r.headerBadge} aria-hidden="true">
                {list.length + marks.length > 99 ? '99+' : list.length + marks.length}
              </span>
            )}
          </button>
          <button
            ref={menuButton}
            className={styles.icon}
            title="Reading options"
            onPointerDown={() => {
              selectedPassage.current = adapter.current?.location(true)
            }}
            aria-label="Reading options"
            aria-expanded={menu}
            onClick={() => {
              setPanel(false)
              setLabelOpen(false)
              setMenu(!menu)
            }}
          >
            <DotsThreeIcon size={20} weight="bold" aria-hidden="true" />
          </button>
        </div>
      </header>

      {immersive && (
        <button
          type="button"
          className={r.exitImmersive}
          onClick={() => setImmersive(false)}
          aria-label="Exit distraction-free reading"
        >
          <ArrowsInSimpleIcon size={15} aria-hidden="true" />
          Show controls
        </button>
      )}

      <OriginMenu
        open={labelOpen && !!activePageMark}
        anchorRef={labelButton}
        onClose={() => closeLabelMenu(true)}
        label="Label bookmark"
        className={r.labelMenu}
      >
        <div className={r.labelMenuHeader}>
          <span className={r.labelMenuTitle}>Label bookmark</span>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            run(saveLabelPopover())
          }}
          style={{ display: 'grid', gap: '10px' }}
        >
          <input
            type="text"
            className={r.labelInput}
            placeholder={activePageMark?.where || 'Add a bookmark title…'}
            aria-label="Bookmark label"
            value={labelDraft}
            onChange={(e) => setLabelDraft(e.target.value)}
          />
          <textarea
            className={r.bookmarkNoteInput}
            placeholder="Add a note (optional)…"
            aria-label="Bookmark note"
            rows={2}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
          />
          <div className={r.categoryRow} role="group" aria-label="Bookmark category">
            {BOOKMARK_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                className={r.categoryPill}
                aria-pressed={catDraft === c.id}
                onClick={() => setCatDraft(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className={r.labelMenuFooter}>
            {labelSaved && (
              <span className={r.saveConfirm} role="status">
                <CheckmarkDraw size={16} />
                Saved
              </span>
            )}
            <button type="button" className={styles.ghost} onClick={() => closeLabelMenu(true)}>
              Cancel
            </button>
            <button type="submit" className={r.smallPrimary}>
              Save
            </button>
          </div>
        </form>
      </OriginMenu>

      <OriginMenu
        open={menu}
        anchorRef={menuButton}
        onClose={() => closeMenu(true)}
        label="Reading options"
        className={r.optionsMenu}
      >
        <button
          type="button"
          className={r.optionsMenuAction}
          disabled={!ready}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            run(bookmarkPassage())
            setMenu(false)
          }}
        >
          <BookmarkSimpleIcon size={18} aria-hidden="true" />
          Bookmark this passage
        </button>
        <button
          type="button"
          className={r.optionsMenuAction}
          disabled={!ready}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            run(highlight('yellow'))
            setMenu(false)
          }}
        >
          <HighlighterIcon size={18} aria-hidden="true" />
          Highlight selection
        </button>
        <button
          type="button"
          className={r.optionsMenuAction}
          onClick={() => {
            openPanel('bookmarks')
            setMenu(false)
          }}
        >
          <BookmarksSimpleIcon size={18} aria-hidden="true" />
          Bookmarks
          {marks.length > 0 && <span className={styles.count}>{marks.length}</span>}
        </button>
        {marks.length > 1 && (
          <div className={r.bookmarkHopRow}>
            <button
              type="button"
              className={r.optionsMenuAction}
              onClick={() => {
                stepBookmark(-1)
                setMenu(false)
              }}
            >
              <CaretLeftIcon size={16} aria-hidden="true" />
              Prev bookmark
            </button>
            <button
              type="button"
              className={r.optionsMenuAction}
              onClick={() => {
                stepBookmark(1)
                setMenu(false)
              }}
            >
              Next bookmark
              <CaretRightIcon size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        <button
          type="button"
          className={r.optionsMenuAction}
          onClick={() => {
            setImmersive((v) => !v)
            setMenu(false)
          }}
        >
          {immersive ? (
            <ArrowsInSimpleIcon size={18} aria-hidden="true" />
          ) : (
            <ArrowsOutSimpleIcon size={18} aria-hidden="true" />
          )}
          {immersive ? 'Show controls' : 'Distraction-free mode'}
        </button>
        {isTtsSupported() && (
          <button
            type="button"
            className={r.optionsMenuAction}
            disabled={!ready}
            onClick={() => {
              setTtsOpen((v) => !v)
              setMenu(false)
            }}
          >
            <SpeakerHighIcon size={18} aria-hidden="true" />
            {ttsOpen ? 'Stop read aloud' : 'Read aloud'}
          </button>
        )}

        <div className={r.menuDivider} />

        <div className={r.menuBlock}>
          <span className={r.menuLabel}>Paper theme</span>
          <div className={r.paperSwatches} role="group" aria-label="Paper theme">
            {PAPER_SWATCHES.map((sw) => (
              <button
                key={sw.id}
                type="button"
                className={r.paperSwatchBtn}
                aria-pressed={appearance.paperTheme === sw.id}
                onClick={() => setAppearance((a) => ({ ...a, paperTheme: sw.id }))}
              >
                <span
                  className={r.paperSwatchDot}
                  style={{ background: sw.bg }}
                  aria-hidden="true"
                />
                <span>{sw.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className={r.dimmerRow}>
          <div className={r.dimmerHead}>
            <label htmlFor="reader-dimmer" className={r.menuLabel}>
              Night dimmer
            </label>
            <span className={r.dimmerValue}>{Math.round(appearance.dimmer * 100)}%</span>
          </div>
          <input
            id="reader-dimmer"
            type="range"
            min={0}
            max={0.45}
            step={0.01}
            value={appearance.dimmer}
            className={r.dimmerSlider}
            aria-label="Night dimmer"
            onChange={(e) =>
              setAppearance((a) => ({ ...a, dimmer: Number(e.target.value) }))
            }
          />
        </div>

        <div className={r.menuDivider} />

        <div className={r.menuBlock}>
          <span className={r.menuLabel}>Font family</span>
          <div className={r.segmented} role="group" aria-label="Font family">
            {FONT_OPTIONS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={prefs.font === f.id}
                onClick={() => setPrefs((p) => ({ ...p, font: f.id }))}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className={r.menuBlock}>
          <span className={r.menuLabel}>Line spacing</span>
          <div className={r.segmented} role="group" aria-label="Line spacing">
            {SPACING_OPTIONS.map((sp) => (
              <button
                key={sp.id}
                type="button"
                aria-pressed={prefs.spacing === sp.id}
                onClick={() => setPrefs((p) => ({ ...p, spacing: sp.id }))}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>

        {book.format === 'epub' && (
          <>
            <div className={r.menuBlock}>
              <span className={r.menuLabel}>Margins</span>
              <div className={r.segmented} role="group" aria-label="Margins">
                {MARGIN_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={layout.margin === m.id}
                    onClick={() => setLayout((l) => ({ ...l, margin: m.id }))}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={layout.spread}
              className={r.menuToggleBtn}
              onClick={() => setLayout((l) => ({ ...l, spread: !l.spread }))}
            >
              <span className={r.menuToggleLeft}>
                <ColumnsIcon size={18} aria-hidden="true" />
                Two-page spread
              </span>
              <span className={r.switchTrack} aria-hidden="true">
                <span className={r.switchThumb} />
              </span>
            </button>
          </>
        )}

        {book.format === 'pdf' && (
          <button
            type="button"
            role="switch"
            aria-checked={layout.autoCropPdf}
            className={r.menuToggleBtn}
            onClick={() => setLayout((l) => ({ ...l, autoCropPdf: !l.autoCropPdf }))}
          >
            <span className={r.menuToggleLeft}>
              <CropIcon size={18} aria-hidden="true" />
              Auto-crop margins
            </span>
            <span className={r.switchTrack} aria-hidden="true">
              <span className={r.switchThumb} />
            </span>
          </button>
        )}

        <button
          type="button"
          role="switch"
          aria-checked={ruler}
          className={r.menuToggleBtn}
          onClick={() => setRuler((v) => !v)}
        >
          <span className={r.menuToggleLeft}>
            <RulerIcon size={18} aria-hidden="true" />
            Focus ruler
          </span>
          <span className={r.switchTrack} aria-hidden="true">
            <span className={r.switchThumb} />
          </span>
        </button>

        {status && status.contents.length > 0 && (
          <>
            <div className={r.menuDivider} />
            <label className={r.menuSelectLabel}>
              Contents
              <span className={styles.select}>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    jump(e.target.value)
                    setMenu(false)
                  }}
                >
                  <option value="" disabled>
                    Choose a chapter
                  </option>
                  {status.contents.map((c, i) => (
                    <option key={i} value={c.target}>
                      {c.title}
                    </option>
                  ))}
                </select>
                <CaretDownIcon size={14} aria-hidden="true" />
              </span>
            </label>
          </>
        )}

        {book.format === 'pdf' && (
          <>
            <div className={r.menuDivider} />
            <form
              className={r.menuForm}
              onSubmit={(e) => {
                e.preventDefault()
                jump(page)
                setMenu(false)
              }}
            >
              <label>
                Go to page
                <input
                  type="number"
                  min="1"
                  placeholder="Page"
                  required
                  value={page}
                  onChange={(e) => setPage(e.target.value)}
                />
              </label>
              <button className={styles.secondary}>Go</button>
            </form>
          </>
        )}
      </OriginMenu>

      {error && !ready && (
        <div className={styles.readerError} role="alert">
          <p>{error}</p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              onClick={() => {
                setError('')
                setRetry((n) => n + 1)
              }}
            >
              Try again
            </button>
            <button type="button" className={styles.secondary} onClick={back}>
              Back to library
            </button>
          </div>
        </div>
      )}
      {error && ready && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {onPage.length > 0 && (
        <button
          type="button"
          className={`${styles.ribbon} ${r.ribbonBtn}`}
          title="Edit page bookmark"
          aria-label="Edit page bookmark"
          onClick={openLabelPopover}
        />
      )}

      <SkeletonReveal ready={ready || !!error} variant="page" className={r.docStage}>
        {showRecap && initialProgress && (
          <div className={r.recapOverlay}>
            <RecapCard
              book={book}
              progress={initialProgress.progress.fraction}
              lastReadAt={initialProgress.progress.updated}
              lastBookmark={lastBookmark}
              lastHighlight={lastHighlight}
              onJump={(loc) => jumpWithReturn(loc)}
              onDismiss={() => setRecapDismissed(true)}
            />
          </div>
        )}
        <ReadingRuler active={ruler} onClose={() => setRuler(false)} />
        {ready && !status?.first && (
          <button
            type="button"
            className={r.sideTurnLeft}
            aria-label="Turn back"
            title="Previous page"
            onClick={() => stepPage(-1)}
          >
            <CaretLeftIcon size={22} weight="bold" aria-hidden="true" />
          </button>
        )}
        {ready && !status?.last && (
          <button
            type="button"
            className={r.sideTurnRight}
            aria-label="Turn forward"
            title="Next page"
            onClick={() => stepPage(1)}
          >
            <CaretRightIcon size={22} weight="bold" aria-hidden="true" />
          </button>
        )}
        {leftSwipeVisible && swipe && (
          <div
            className={
              swipe.blocked ? `${r.swipeEdgeLeft} ${r.swipeEdgeBlocked}` : r.swipeEdgeLeft
            }
            style={{
              opacity: Math.min(1, swipe.progress * 1.15),
              transform: `translateY(-50%) scale(${(0.82 + swipe.progress * 0.22).toFixed(3)})`,
            }}
            aria-hidden="true"
          >
            <CaretLeftIcon size={16} weight="bold" />
            <span>{swipe.blocked ? 'Start' : 'Previous page'}</span>
          </div>
        )}
        {rightSwipeVisible && swipe && (
          <div
            className={
              swipe.blocked ? `${r.swipeEdgeRight} ${r.swipeEdgeBlocked}` : r.swipeEdgeRight
            }
            style={{
              opacity: Math.min(1, swipe.progress * 1.15),
              transform: `translateY(-50%) scale(${(0.82 + swipe.progress * 0.22).toFixed(3)})`,
            }}
            aria-hidden="true"
          >
            <span>{swipe.blocked ? 'End' : 'Next page'}</span>
            <CaretRightIcon size={16} weight="bold" />
          </div>
        )}
        <div
          ref={host}
          className={
            swipe?.active
              ? `${styles.document} ${r.docHost}`
              : `${styles.document} ${r.docHost} ${r.docHostSpring}`
          }
          style={swipeStyle}
          tabIndex={0}
          aria-label={book.title + ' reading area'}
          onScroll={() => {
            if (picked) setPicked(adapter.current?.selectionRect())
          }}
        />
      </SkeletonReveal>

      {ready && !panel && !picked && (
        <VelocityTilt
          className={
            onPage.length > 0
              ? `${r.quickMarkFab} ${r.quickMarkFabActive}`
              : r.quickMarkFab
          }
          onTap={() => run(togglePage())}
          title={onPage.length ? 'Remove page bookmark' : 'Quick bookmark this page'}
          aria-label={onPage.length ? 'Remove page bookmark' : 'Quick bookmark this page'}
        >
          {markPulse ? (
            <CheckmarkDraw size={21} />
          ) : (
            <BookmarkSimpleIcon
              size={21}
              weight={onPage.length ? 'fill' : 'regular'}
              aria-hidden="true"
            />
          )}
        </VelocityTilt>
      )}

      {picked && (
        <Toolbar
          rect={picked}
          touch={
            matchMedia('(pointer: coarse)').matches ||
            (navigator.maxTouchPoints > 0 && innerWidth <= 900)
          }
          onColor={(c) => {
            run(highlight(c))
            setPicked(undefined)
          }}
          onNote={() => {
            run(highlight('yellow').then(edit))
            setPicked(undefined)
          }}
          onBookmark={() => {
            run(bookmarkPassage())
            setPicked(undefined)
          }}
          onDefine={() => {
            handleDefine()
            setPicked(undefined)
          }}
          onCopyCitation={() => {
            void handleCopyCitation()
            setPicked(undefined)
          }}
        />
      )}
      {defineTarget && (
        <DefinePopover
          text={defineTarget.text}
          rect={defineTarget.rect}
          book={book}
          where={defineTarget.where}
          onClose={() => setDefineTarget(null)}
        />
      )}
      {footnote && (
        <div
          ref={footnoteRef}
          role="dialog"
          aria-label={`Footnote ${footnote.label}`}
          className={r.footnotePopover}
          style={getFootnoteStyle(footnote.rect)}
        >
          <div className={r.footnoteHeader}>
            <span className={r.footnoteLabel}>Note {footnote.label}</span>
            <button
              type="button"
              className={r.footnoteClose}
              onClick={() => setFootnote(null)}
              aria-label="Close footnote"
            >
              <XIcon size={15} />
            </button>
          </div>
          <p className={r.footnoteBody}>{footnote.text}</p>
        </div>
      )}
      <SearchPanel
        open={searchOpen}
        onSearch={(q, sig) => adapter.current?.search?.(q, sig) ?? Promise.resolve([])}
        onJump={(loc) => {
          jumpWithReturn(loc)
        }}
        onClose={() => setSearchOpen(false)}
      />
      {ttsOpen && ready && (
        <TtsBar
          getText={() => adapter.current?.getVisibleText?.() ?? ''}
          onNextPage={() => adapter.current?.step(1)}
          onClose={() => setTtsOpen(false)}
          pageKey={status?.label ?? ''}
        />
      )}
      {panel && (
        <NotesPanel
          book={book}
          list={list}
          marks={marks}
          view={view}
          onView={setView}
          editing={editing}
          onClose={closePanel}
          onJump={(a) => jumpWithReturn({ ...a.location, text: undefined })}
          onJumpMark={(m) => jumpWithReturn(m.location)}
        />
      )}

      {resumeSpot && !returnSpot && !immersive && (
        <div className={r.resumePill} role="region" aria-label="Continue reading from bookmark">
          <BookmarkSimpleIcon size={15} weight="fill" className={r.resumePillIcon} aria-hidden="true" />
          <span className={r.resumePillText}>
            <strong>Continue here:</strong> “{resumeSpot.excerpt}”
          </span>
          <button
            type="button"
            className={r.returnPillClose}
            aria-label="Dismiss continue indicator"
            onClick={() => setResumeSpot(null)}
          >
            <XIcon size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {returnSpot && !immersive && (
        <div className={r.returnPill} role="region" aria-label="Return to previous reading spot">
          <button type="button" className={r.returnPillAction} onClick={jumpBack}>
            <ArrowUUpLeftIcon size={15} weight="bold" aria-hidden="true" />
            <span>Return to {returnSpot.where}</span>
          </button>
          <button
            type="button"
            className={r.returnPillClose}
            aria-label="Dismiss return button"
            onClick={() => setReturnSpot(null)}
          >
            <XIcon size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      <footer className={`${styles.readerFooter} ${r.footerWrap}`}>
        <div
          className={
            scrubbing !== null ? `${r.scrubberWrap} ${r.scrubberWrapActive}` : r.scrubberWrap
          }
        >
          <div className={r.scrubberTrack} aria-hidden="true">
            <div className={r.scrubberFill} style={{ width: `${displayFraction * 100}%` }} />
          </div>
          {sortedMarks.map((m) => (
            <button
              key={m.id ?? `${m.order}-${m.created}`}
              type="button"
              className={r.scrubberPin}
              style={{ left: `${Math.min(99, Math.max(1, m.order * 100))}%` }}
              title={m.label ? `${m.label} (${m.where})` : `Bookmark · ${m.where}`}
              aria-label={`Jump to bookmark: ${m.label || m.where}`}
              onClick={(e) => {
                e.stopPropagation()
                jumpWithReturn(m.location)
              }}
            />
          ))}
          {scrubbing !== null && (
            <span
              className={r.scrubberBubble}
              style={{ left: `${Math.min(96, Math.max(4, displayFraction * 100))}%` }}
              aria-hidden="true"
            >
              {displayPercent}%
            </span>
          )}
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(displayFraction * 1000)}
            disabled={!canScrub}
            aria-label="Reading progress"
            aria-valuetext={`${displayPercent}%`}
            className={r.scrubberInput}
            onChange={(e) => setScrubbing(Number(e.target.value))}
            onPointerUp={(e) => commitScrub(Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => {
              if (
                ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)
              ) {
                commitScrub(Number((e.target as HTMLInputElement).value))
              }
            }}
            onBlur={() => {
              if (scrubbing !== null) commitScrub(scrubbing)
            }}
          />
        </div>

        <div>
          <div className={styles.group}>
            <button
              className={styles.icon}
              title={book.format === 'pdf' ? 'Zoom out' : 'Decrease font size'}
              aria-label={book.format === 'pdf' ? 'Zoom out' : 'Decrease font size'}
              disabled={!ready}
              onClick={() => resize(-1)}
            >
              <MinusIcon size={16} aria-hidden="true" />
            </button>
            {book.format === 'pdf' ? (
              <MagnifyingGlassIcon size={16} aria-hidden="true" />
            ) : (
              <TextAaIcon size={18} aria-hidden="true" />
            )}
            <button
              className={styles.icon}
              title={book.format === 'pdf' ? 'Zoom in' : 'Increase font size'}
              aria-label={book.format === 'pdf' ? 'Zoom in' : 'Increase font size'}
              disabled={!ready}
              onClick={() => resize(1)}
            >
              <PlusIcon size={16} aria-hidden="true" />
            </button>
          </div>
          <ThemeToggle
            className={styles.icon}
            size={20}
            label="Night mode"
            onToggle={() => {
              if (appearance.paperTheme !== 'auto') {
                setAppearance((a) => ({ ...a, paperTheme: 'auto' }))
              }
            }}
          />
        </div>

        <div>
          <button
            className={styles.icon}
            title="Previous page"
            aria-label="Previous page"
            disabled={!ready || status?.first}
            onClick={() => stepPage(-1)}
          >
            <CaretLeftIcon size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={r.statusReadoutBtn}
            onClick={cycleFooterMode}
            title={`Tap to switch readout · Daily goal: ${Math.round(todayMins)} / ${dailyGoal} min`}
            aria-label={`Reading status: ${footerReadout}. Click to switch view.`}
          >
            <svg
              className={r.goalRing}
              viewBox="0 0 16 16"
              aria-hidden="true"
            >
              <circle className={r.goalRingTrack} cx="8" cy="8" r={GOAL_RING_R} />
              <circle
                className={r.goalRingFill}
                cx="8"
                cy="8"
                r={GOAL_RING_R}
                strokeDasharray={GOAL_RING_C}
                strokeDashoffset={GOAL_RING_C * (1 - goalRatio)}
              />
            </svg>
            {status ? <Odometer value={footerReadout} /> : footerReadout}
          </button>
          <button
            className={styles.icon}
            title="Next page"
            aria-label="Next page"
            disabled={!ready || status?.last}
            onClick={() => stepPage(1)}
          >
            <CaretRightIcon size={20} aria-hidden="true" />
          </button>
        </div>
      </footer>
    </main>
  )
}
