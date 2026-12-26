import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookmarkSimpleIcon,
  DotsSixVerticalIcon,
  ExportIcon,
  NotePencilIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react'
import {
  db,
  errorMessage,
  type Annotation,
  type Book,
  type Bookmark,
  type BookmarkCategory,
  type HighlightColor,
} from '../db'
import {
  BOOKMARK_CATEGORIES,
  COLORS,
  COLOR_ORDER,
  categoryLabel,
  sortAnnotations,
  sortBookmarks,
  toMarkdown,
} from './core'
import {
  CheckmarkDraw,
  DeleteCollapse,
  DraggableList,
  ExpandableSearch,
  ProgressButton,
  SwipeRow,
  useToast,
  type DragHandleProps,
} from '../ui'
import styles from '../App.module.css'
import r from '../reader/reader.module.css'

const Swatch = ({ color }: { color: HighlightColor }) => (
  <i className={styles.swatch} style={{ background: COLORS[color].fill }} />
)

function categoryBadgeClass(cat?: BookmarkCategory): string {
  if (cat === 'quote') return `${r.categoryBadge} ${r.badgeQuote}`
  if (cat === 'revisit') return `${r.categoryBadge} ${r.badgeRevisit}`
  if (cat === 'note') return `${r.categoryBadge} ${r.badgeNote}`
  return r.categoryBadge
}

// Saves 400 ms after typing stops, on blur, and on unmount so closing the panel never drops a note.
function Note({
  a,
  fail,
  onStatus,
}: {
  a: Annotation
  fail: (e: unknown) => void
  onStatus: (s: 'idle' | 'saving' | 'saved') => void
}) {
  const [note, setNote] = useState(a.note)
  const latest = useRef(a.note)
  const saved = useRef(a.note)
  const timer = useRef(0)
  const save = (silent = false) => {
    window.clearTimeout(timer.current)
    if (latest.current === saved.current) return
    saved.current = latest.current
    if (!silent) onStatus('saving')
    db.annotations
      .update(a.id!, { note: latest.current, updated: Date.now() })
      .then(() => {
        if (!silent) onStatus('saved')
      })
      .catch(fail)
  }
  // save reads only refs and stable values, so the first render's copy is current at unmount.
  useEffect(() => () => save(true), []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <textarea
      aria-label="Note"
      placeholder="Add a note…"
      autoFocus
      rows={3}
      value={note}
      onBlur={() => save(false)}
      onChange={(e) => {
        setNote((latest.current = e.target.value))
        onStatus('saving')
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => save(false), 400)
      }}
    />
  )
}

type View = 'highlights' | 'bookmarks'
type BookmarkWithId = Bookmark & { id: number }

export default function NotesPanel({
  book,
  list,
  marks,
  view,
  onView,
  editing,
  onJump,
  onJumpMark,
  onClose,
}: {
  book: Book
  list: Annotation[]
  marks: Bookmark[]
  view: View
  onView: (v: View) => void
  editing?: number
  onJump: (a: Annotation) => void
  onJumpMark: (m: Bookmark) => void
  onClose: () => void
}) {
  const toast = useToast()
  const [shown, setShown] = useState<HighlightColor[]>([])
  const [open, setOpen] = useState(editing)
  const [error, setError] = useState('')
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [seen, setSeen] = useState(editing)
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState<'all' | BookmarkCategory>('all')

  // Inline bookmark editing state
  const [editingMark, setEditingMark] = useState<number>()
  const [markLabelDraft, setMarkLabelDraft] = useState('')
  const [markNoteDraft, setMarkNoteDraft] = useState('')
  const [markCatDraft, setMarkCatDraft] = useState<BookmarkCategory>('page')
  const [markSavedId, setMarkSavedId] = useState<number>()

  // Button-triggered DeleteCollapse state
  const [collapsingMarks, setCollapsingMarks] = useState<Set<number>>(() => new Set())
  const [collapsingAnns, setCollapsingAnns] = useState<Set<number>>(() => new Set())

  const panel = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const markSavedTimer = useRef(0)

  useEffect(() => () => window.clearTimeout(markSavedTimer.current), [])

  if (seen !== editing) {
    setSeen(editing)
    setOpen(editing)
    setSaveState('idle')
  } // a mark clicked on the page opens its item

  const fail = (e: unknown) => setError(errorMessage(e))

  const share = async () => {
    // oxlint-disable-next-line no-control-regex -- control chars are illegal in file names
    const safeTitle = book.title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').slice(0, 120)
    const file = new File([toMarkdown(book, list, Date.now(), marks)], `${safeTitle} – highlights.md`, {
      type: 'text/markdown',
    })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: book.title })
      } catch (e) {
        if ((e as Error).name !== 'AbortError') {
          fail(e)
          throw e
        }
      }
      return
    }
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 60000)
  }

  const term = search.trim().toLocaleLowerCase()

  const items = useMemo(() => {
    return sortAnnotations(list).filter((a) => {
      if (shown.length && !shown.includes(a.color)) return false
      if (!term) return true
      const hay = `${a.location.text ?? ''} ${a.note} ${a.where} ${COLORS[a.color].label}`.toLocaleLowerCase()
      return hay.includes(term)
    })
  }, [list, shown, term])

  const sortedMarks = useMemo(() => sortBookmarks(marks), [marks])

  const filteredMarks = useMemo(() => {
    return sortedMarks.filter((m) => {
      const cat = m.category ?? 'page'
      if (catFilter !== 'all' && cat !== catFilter) return false
      if (!term) return true
      const hay = `${m.label ?? ''} ${m.note ?? ''} ${m.where} ${m.excerpt} ${categoryLabel(m.category)}`.toLocaleLowerCase()
      return hay.includes(term)
    })
  }, [sortedMarks, catFilter, term])

  const canDragMarks = view === 'bookmarks' && !term && catFilter === 'all' && editingMark === undefined
  const draggableMarks = useMemo(
    () => filteredMarks.filter((m): m is BookmarkWithId => m.id !== undefined),
    [filteredMarks],
  )

  // Delete highlight from Dexie + push Undo toast
  const performDeleteAnnotation = async (a: Annotation) => {
    if (a.id === undefined) return
    const next = items[items.indexOf(a) + 1]
    try {
      await db.annotations.delete(a.id)
    } catch (e) {
      fail(e)
      return
    }
    setCollapsingAnns((prev) => {
      if (!prev.has(a.id!)) return prev
      const copy = new Set(prev)
      copy.delete(a.id!)
      return copy
    })
    setError('')
    const { id: _id, ...rest } = a
    toast.push({
      message: 'Highlight deleted',
      tone: 'neutral',
      action: {
        label: 'Undo',
        onClick: () => {
          void db.annotations.add(rest).catch(fail)
        },
      },
    })
    ;(next ? panel.current?.querySelector<HTMLElement>(`[data-id="${next.id}"] button`) : heading.current)?.focus()
  }

  const collapseDeleteAnnotation = (a: Annotation) => {
    if (a.id === undefined) return
    setCollapsingAnns((prev) => new Set(prev).add(a.id!))
  }

  // Delete bookmark from Dexie + push Undo toast
  const performDeleteMark = async (m: Bookmark) => {
    if (m.id === undefined) return
    const next = filteredMarks[filteredMarks.indexOf(m) + 1]
    try {
      await db.marks.delete(m.id)
    } catch (e) {
      fail(e)
      return
    }
    setCollapsingMarks((prev) => {
      if (!prev.has(m.id!)) return prev
      const copy = new Set(prev)
      copy.delete(m.id!)
      return copy
    })
    if (editingMark === m.id) setEditingMark(undefined)
    setError('')
    const { id: _id, ...rest } = m
    toast.push({
      message: 'Bookmark deleted',
      tone: 'neutral',
      action: {
        label: 'Undo',
        onClick: () => {
          void db.marks.add(rest).catch(fail)
        },
      },
    })
    ;(next ? panel.current?.querySelector<HTMLElement>(`[data-mark="${next.id}"] button`) : heading.current)?.focus()
  }

  const collapseDeleteMark = (m: Bookmark) => {
    if (m.id === undefined) return
    setCollapsingMarks((prev) => new Set(prev).add(m.id!))
  }

  const startEditMark = (m: Bookmark) => {
    if (editingMark === m.id) {
      setEditingMark(undefined)
      return
    }
    setEditingMark(m.id)
    setMarkLabelDraft(m.label ?? '')
    setMarkNoteDraft(m.note ?? '')
    setMarkCatDraft(m.category ?? 'page')
  }

  const saveEditMark = async (m: Bookmark) => {
    if (m.id === undefined) return
    try {
      await db.marks.update(m.id, {
        label: markLabelDraft.trim() || undefined,
        note: markNoteDraft.trim() || undefined,
        category: markCatDraft,
      })
      setEditingMark(undefined)
      setMarkSavedId(m.id)
      window.clearTimeout(markSavedTimer.current)
      markSavedTimer.current = window.setTimeout(() => setMarkSavedId(undefined), 1400)
      toast.push({ message: 'Bookmark updated', tone: 'success' })
    } catch (e) {
      fail(e)
    }
  }

  const handleReorderMarks = (next: BookmarkWithId[]) => {
    const updated = next.map((m, idx) => ({ ...m, sortOrder: idx }))
    void db.marks.bulkPut(updated).catch(fail)
  }

  const renderBookmarkRow = (m: Bookmark, dragHandle?: DragHandleProps) => {
    const isEditing = editingMark === m.id
    const showSaved = markSavedId === m.id
    const isCollapsing = m.id !== undefined && collapsingMarks.has(m.id)

    return (
      <li key={m.id} data-mark={m.id} style={{ listStyle: 'none' }}>
        <DeleteCollapse
          collapsing={isCollapsing}
          onCollapsed={() => void performDeleteMark(m)}
        >
          <SwipeRow
            onDelete={() => performDeleteMark(m)}
            onSecondary={() => onJumpMark(m)}
            secondaryLabel="Jump"
            deleteLabel="Delete"
          >
            <div className={dragHandle ? r.rowCard : `${r.rowCard} ${r.rowCardNoHandle}`}>
              {dragHandle && (
                <span
                  className={
                    dragHandle.isDragging ? `${r.dragHandle} ${r.dragHandleActive}` : r.dragHandle
                  }
                  title="Drag to reorder"
                  aria-hidden="true"
                  onPointerDown={dragHandle.onPointerDown}
                >
                  <DotsSixVerticalIcon size={16} weight="bold" aria-hidden="true" />
                </span>
              )}
            <div className={r.rowMain}>
              <div className={r.rowMeta}>
                <BookmarkSimpleIcon
                  size={13}
                  weight="fill"
                  className={styles.markIcon}
                  aria-hidden="true"
                />
                <span className={categoryBadgeClass(m.category)}>
                  {categoryLabel(m.category)}
                </span>
                <span>{m.where}</span>
                {m.created > 0 && (
                  <span>
                    · {new Date(m.created).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </span>
                )}
                {showSaved && (
                  <span className={r.saveConfirm} role="status">
                    <CheckmarkDraw size={14} />
                  </span>
                )}
              </div>
              {m.label && <div className={r.rowLabel}>{m.label}</div>}
              <button type="button" className={r.rowExcerpt} onClick={() => onJumpMark(m)}>
                {m.excerpt || 'Go to ' + m.where}
              </button>
              {m.note && !isEditing && <p className={r.rowNoteText}>{m.note}</p>}
            </div>
              <div className={r.rowActions}>
                <button
                  type="button"
                  className={r.rowActionBtn}
                  aria-expanded={isEditing}
                  aria-label={isEditing ? 'Close edit' : 'Edit bookmark, ' + (m.label || m.where)}
                  onClick={() => startEditMark(m)}
                >
                  {isEditing ? (
                    'Done'
                  ) : (
                    <>
                      <NotePencilIcon size={15} aria-hidden="true" />
                      Edit
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className={r.rowActionBtn}
                  aria-label={'Delete bookmark, ' + m.where}
                  title="Delete bookmark"
                  onClick={() => collapseDeleteMark(m)}
                >
                  <TrashIcon size={15} aria-hidden="true" />
                </button>
              </div>

            {isEditing && (
              <form
                className={r.bookmarkEdit}
                onSubmit={(e) => {
                  e.preventDefault()
                  void saveEditMark(m)
                }}
              >
                <input
                  type="text"
                  className={r.labelInput}
                  placeholder={m.where || 'Bookmark label…'}
                  aria-label="Bookmark label"
                  autoFocus
                  value={markLabelDraft}
                  onChange={(e) => setMarkLabelDraft(e.target.value)}
                />
                <textarea
                  className={r.bookmarkNoteInput}
                  placeholder="Add a note about this bookmark…"
                  aria-label="Bookmark note"
                  rows={2}
                  value={markNoteDraft}
                  onChange={(e) => setMarkNoteDraft(e.target.value)}
                />
                <div className={r.categoryRow} role="group" aria-label="Bookmark category">
                  {BOOKMARK_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={r.categoryPill}
                      aria-pressed={markCatDraft === c.id}
                      onClick={() => setMarkCatDraft(c.id)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <div className={r.bookmarkEditActions}>
                  <button
                    type="button"
                    className={styles.dangerGhost}
                    onClick={() => collapseDeleteMark(m)}
                  >
                    <TrashIcon size={15} aria-hidden="true" />
                    Delete
                  </button>
                  <div className={r.bookmarkEditRight}>
                    <button
                      type="button"
                      className={styles.ghost}
                      onClick={() => setEditingMark(undefined)}
                    >
                      Cancel
                    </button>
                    <button type="submit" className={r.smallPrimary}>
                      Save
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
          </SwipeRow>
        </DeleteCollapse>
      </li>
    )
  }

  return (
    <aside ref={panel} className={styles.notes} aria-label="Notes & highlights">
      <header>
        <h2 ref={heading} tabIndex={-1}>
          Notes & highlights
        </h2>
        <button
          className={styles.icon}
          aria-label="Close notes"
          autoFocus={editing === undefined}
          onClick={onClose}
        >
          <XIcon size={18} aria-hidden="true" />
        </button>
      </header>

      <div className={r.notesSubbar}>
        <div className={styles.views} role="group" aria-label="Show">
          <button aria-pressed={view === 'highlights'} onClick={() => onView('highlights')}>
            Highlights <span>{list.length}</span>
          </button>
          <button aria-pressed={view === 'bookmarks'} onClick={() => onView('bookmarks')}>
            Bookmarks <span>{marks.length}</span>
          </button>
        </div>
        <ExpandableSearch
          className={r.notesSearch}
          value={search}
          onChange={setSearch}
          placeholder={view === 'bookmarks' ? 'Filter bookmarks…' : 'Filter highlights…'}
          ariaLabel="Filter notes and bookmarks"
        />
      </div>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      {view === 'bookmarks' ? (
        <>
          <div className={r.categoryChips} role="group" aria-label="Filter bookmark categories">
            <button
              type="button"
              className={r.categoryChip}
              aria-pressed={catFilter === 'all'}
              onClick={() => setCatFilter('all')}
            >
              All
            </button>
            {BOOKMARK_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                className={r.categoryChip}
                aria-pressed={catFilter === c.id}
                onClick={() => setCatFilter(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          {marks.length ? (
            filteredMarks.length ? (
              canDragMarks ? (
                <DraggableList
                  items={draggableMarks}
                  onReorder={handleReorderMarks}
                  renderItem={(m, handleProps) => renderBookmarkRow(m, handleProps)}
                />
              ) : (
                <div className={r.notesList}>
                  {filteredMarks.map((m) => renderBookmarkRow(m))}
                </div>
              )
            ) : (
              <div className={styles.noteEmpty}>
                <span>No bookmarks match your filter.</span>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => {
                    setCatFilter('all')
                    setSearch('')
                  }}
                >
                  Clear filters
                </button>
              </div>
            )
          ) : (
            <p className={styles.noteEmpty}>
              Tap the bookmark button at the top to mark a page, or select text and choose Bookmark
              this passage.
            </p>
          )}
        </>
      ) : (
        <>
          <div className={styles.filters} role="group" aria-label="Show colors">
            {COLOR_ORDER.map((c) => (
              <button
                key={c}
                aria-pressed={shown.includes(c)}
                onClick={() =>
                  setShown(shown.includes(c) ? shown.filter((s) => s !== c) : [...shown, c])
                }
              >
                <Swatch color={c} />
                {COLORS[c].label}
              </button>
            ))}
          </div>

          {list.length ? (
            items.length ? (
              <div className={r.notesList}>
                {items.map((a) => {
                  const isCollapsing = a.id !== undefined && collapsingAnns.has(a.id)
                  return (
                    <DeleteCollapse
                      key={a.id}
                      collapsing={isCollapsing}
                      onCollapsed={() => void performDeleteAnnotation(a)}
                    >
                      <SwipeRow
                        onDelete={() => performDeleteAnnotation(a)}
                        onSecondary={() => onJump(a)}
                        secondaryLabel="Jump"
                        deleteLabel="Delete"
                      >
                        <div data-id={a.id} className={`${r.rowCard} ${r.rowCardNoHandle}`}>
                          <div className={r.rowMain}>
                            <span className={r.rowMeta}>
                              <Swatch color={a.color} />
                              {COLORS[a.color].label} · {a.where}
                            </span>
                            <button
                              type="button"
                              className={r.rowExcerpt}
                              onClick={() => onJump(a)}
                            >
                              {a.location.text}
                            </button>
                            {open === a.id ? (
                              <div className={styles.noteEdit}>
                                <div role="group" aria-label="Color">
                                  {COLOR_ORDER.map((c) => (
                                    <button
                                      key={c}
                                      aria-label={'Change to ' + COLORS[c].label}
                                      aria-pressed={a.color === c}
                                      onClick={() =>
                                        db.annotations
                                          .update(a.id!, { color: c, updated: Date.now() })
                                          .catch(fail)
                                      }
                                    >
                                      <Swatch color={c} />
                                    </button>
                                  ))}
                                </div>
                                <Note a={a} fail={fail} onStatus={setSaveState} />
                                <div className={styles.noteEditFooter}>
                                  <button
                                    type="button"
                                    className={styles.dangerGhost}
                                    onClick={() => collapseDeleteAnnotation(a)}
                                  >
                                    <TrashIcon size={16} aria-hidden="true" />
                                    Delete highlight
                                  </button>
                                  {saveState !== 'idle' && (
                                    <span className={styles.noteSaveState} role="status">
                                      {saveState === 'saving' ? 'Saving…' : 'Saved'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              a.note && <p className={r.rowNoteText}>{a.note}</p>
                            )}
                          </div>
                          <div className={r.rowActions}>
                            <button
                              type="button"
                              className={open === a.id ? styles.secondary : r.rowActionBtn}
                              aria-expanded={open === a.id}
                              onClick={() => {
                                setSaveState('idle')
                                setOpen(open === a.id ? undefined : a.id)
                              }}
                            >
                              {open === a.id ? (
                                'Done'
                              ) : (
                                <>
                                  <NotePencilIcon size={15} aria-hidden="true" />
                                  Edit
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </SwipeRow>
                    </DeleteCollapse>
                  )
                })}
              </div>
            ) : (
              <div className={styles.noteEmpty}>
                <span>No highlights match your filters.</span>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => {
                    setShown([])
                    setSearch('')
                  }}
                >
                  Show all
                </button>
              </div>
            )
          ) : (
            <p className={styles.noteEmpty}>
              Select text and choose a color to highlight it.
            </p>
          )}
        </>
      )}

      <ProgressButton
        className={r.exportBtn}
        disabled={!list.length && !marks.length}
        onAction={share}
        doneLabel="Exported"
      >
        <ExportIcon size={16} aria-hidden="true" />
        <span>Export</span>
      </ProgressButton>
    </aside>
  )
}
