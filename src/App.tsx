import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { liveQuery } from 'dexie'
import { db, errorMessage, type Book, type BookShelf } from './db'
import { samples } from './library/samples'
import { Shelf } from './Shelf'
import { setThemeWithInk, useTheme, type Theme } from './theme'
import { OriginMenu, ThemeToggle } from './ui'
import { ArrowsDownUpIcon, BooksIcon, CaretDownIcon, CaretLeftIcon, CaretRightIcon, ChartBarIcon, CheckIcon, DesktopIcon, MagnifyingGlassIcon, MoonIcon, PlusIcon, SlidersHorizontalIcon, StackIcon, SunIcon, TrashIcon, XIcon } from '@phosphor-icons/react'
import styles from './App.module.css'

const Reader = lazy(() => import('./reader/Reader'))
const StatsView = lazy(() => import('./stats/StatsView'))
interface Result { name:string; message:string; failed?:boolean; id?:number; suggestion?:string }
type Sort = 'added' | 'title' | 'author'
/** All books, the sample shelf, or a custom shelf id. */
type View = 'all' | 'sample' | number
function BookMark() {
  return (
    <span className={styles.brandMark} aria-hidden="true">
      <svg viewBox="0 0 32 32" width="28" height="28" fill="none">
        <path
          d="M5 25V12.5C5 6.8 10 3.5 16 3.5C22 3.5 27 6.8 27 12.5V25"
          stroke="var(--brass, var(--rust))"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <line x1="4" y1="26.5" x2="28" y2="26.5" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
        <rect x="8.5" y="13" width="3.8" height="11.5" rx="1" fill="var(--ink)" />
        <rect x="13.8" y="10.5" width="4" height="14" rx="1" fill="var(--brass, var(--ink))" />
        <rect
          x="19.8"
          y="13.2"
          width="3.8"
          height="11.3"
          rx="1"
          fill="var(--rust)"
          transform="rotate(-11 21.7 24.5)"
        />
        <path
          d="M16 5.6L16.65 7.35L18.4 8L16.65 8.65L16 10.4L15.35 8.65L13.6 8L15.35 7.35L16 5.6Z"
          fill="var(--rust)"
          className={styles.brandSpark}
        />
      </svg>
    </span>
  )
}
const withBooks = (id: number, change: (books: number[]) => number[]) => db.shelves.where('id').equals(id).modify(s => { s.books = change(s.books) })

export default function App() {
  const [books,setBooks] = useState<Book[]>([]), [shelves,setShelves] = useState<BookShelf[]>([]), [loaded,setLoaded] = useState(false)
  const [view,setView] = useState<View>('all'), [query,setQuery] = useState(''), [sort,setSort] = useState<Sort>('added')
  const [reader,setReader] = useState<Book>(), [tools,setTools] = useState(false), [stats,setStats] = useState(false)
  const [results,setResults] = useState<Result[]>([]), [busy,setBusy] = useState(false), [note,setNote] = useState('')
  const [creating,setCreating] = useState(false), [shelfName,setShelfName] = useState('')
  const [managing,setManaging] = useState(false), [pickQuery,setPickQuery] = useState(''), [confirmDelete,setConfirmDelete] = useState(false)
  const [creditsOpen,setCreditsOpen] = useState(false), [creditsText,setCreditsText] = useState('')
  const [shelfMenuOpen,setShelfMenuOpen] = useState(false), [sortMenuOpen,setSortMenuOpen] = useState(false), [homeReset,setHomeReset] = useState(0)
  const fileInput = useRef<HTMLInputElement>(null), restoreInput = useRef<HTMLInputElement>(null)
  const attach = useRef<number | undefined>(undefined), dialog = useRef<HTMLDialogElement>(null), manageDialog = useRef<HTMLDialogElement>(null), creditsDialog = useRef<HTMLDialogElement>(null)
  const shelfMenuBtn = useRef<HTMLButtonElement>(null), sortMenuBtn = useRef<HTMLButtonElement>(null)
  const [dragOver,setDragOver] = useState(false), importing = useRef(false)
  const [persisted,setPersisted] = useState(false), theme = useTheme()
  useEffect(() => {
    const sub = liveQuery(() => db.books.toArray()).subscribe({
      next: rows => { setBooks(rows); setLoaded(true) },error: e => { setNote(errorMessage(e)); setLoaded(true) },
    })
    const shelfSub = liveQuery(() => db.shelves.toArray()).subscribe({ next:setShelves,error: e => setNote(errorMessage(e)) })
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {})
    return () => { sub.unsubscribe(); shelfSub.unsubscribe() }
  },[])
  useEffect(() => {
    if (tools) dialog.current?.showModal(); else dialog.current?.close()
  },[tools])
  useEffect(() => {
    if (managing) manageDialog.current?.showModal(); else manageDialog.current?.close()
  },[managing])
  useEffect(() => {
    if (creditsOpen) {
      creditsDialog.current?.showModal()
      if (!creditsText) {
        fetch(import.meta.env.BASE_URL + 'samples/CREDITS.txt')
          .then(r => r.ok ? r.text() : Promise.reject(new Error('Could not load credits.')))
          .then(setCreditsText)
          .catch(() => setCreditsText('Project Gutenberg public domain editions. Reload online to view full credits.'))
      }
    } else {
      creditsDialog.current?.close()
    }
  },[creditsOpen,creditsText])
  const active = typeof view === 'number' ? shelves.find(s => s.id === view) : undefined
  const shown: View = typeof view === 'number' && !active ? 'all' : view   // a deleted shelf falls back to All books
  const sample = shown === 'sample'
  const members = useMemo(() => new Set(active?.books),[active])
  const displayed = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    return (sample ? samples : active ? books.filter(b => members.has(b.id)) : books).filter(b => (b.title + ' ' + b.author).toLocaleLowerCase().includes(term)).sort((a,b) =>
      sort === 'added' ? b.added - a.added : a[sort].localeCompare(b[sort]) || a.title.localeCompare(b.title))
  },[sample,active,members,books,sort,query])
  const changeShelf = (next: View) => { setView(next); setQuery('') }
  const resetHome = () => {
    setView('all'); setQuery(''); setSort('added')
    setCreating(false); setShelfName('')
    setShelfMenuOpen(false); setSortMenuOpen(false)
    setTools(false); setManaging(false); setCreditsOpen(false); setStats(false); setReader(undefined)
    setResults([]); setNote('')
    setHomeReset(n => n + 1)
  }
  const choose = (id?:number) => { attach.current = id; fileInput.current?.click() }
  const persist = async () => {
    const granted = await navigator.storage?.persist?.()
    setPersisted(!!granted)
    return granted
  }
  const importFiles = async (files: File[],id?:number) => {
    if (importing.current || !files.length) return
    importing.current = true; setBusy(true); setNote('')
    const rows: Result[] = files.map(f => ({name:f.name,message:'Waiting'})), added: number[] = []
    setResults([...rows])
    persist().catch(() => {})
    try {
      const { importFile } = await import('./library/import')
      let success = false
      for (let i = 0; i < files.length; i++) {
        rows[i] = { name:files[i].name,message:'Importing…' }; setResults([...rows])
        try {
          const r = await importFile(files[i],id)
          rows[i] = { name:files[i].name,...r }; success = true
          if (r.id) added.push(r.id)
        } catch (e) { rows[i] = { name:files[i].name,message:errorMessage(e),failed:true } }
        setResults([...rows])
      }
      // Importing while a custom shelf is open puts the books on it too.
      if (active && added.length) await withBooks(active.id,list => [...new Set([...list,...added])])
      if (success && sample) changeShelf('all')
    } catch (e) { setNote(errorMessage(e)) }
    finally { setBusy(false); importing.current = false }
  }
  const applySuggestion = async (i: number) => {
    const { id,suggestion } = results[i]
    if (!id || !suggestion) return
    try {
      await db.books.update(id,{ title:suggestion })
      setResults(list => list.map((r,j) => j === i ? { ...r,message:'Renamed to “' + suggestion + '”',suggestion:undefined } : r))
    } catch (e) { setNote(errorMessage(e)) }
  }
  const cancelCreate = () => { setCreating(false); setShelfName('') }
  const createShelf = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = shelfName.trim()
    if (!name) return
    try {
      const existing = shelves.find(s => s.name.toLocaleLowerCase() === name.toLocaleLowerCase())
      const id = existing?.id ?? await db.shelves.add({ name,books:[] as number[],created:Date.now() } as BookShelf)
      cancelCreate(); changeShelf(id)
      if (!existing && books.length) setManaging(true)
    } catch (error) { setNote(errorMessage(error)) }
  }
  const deleteShelf = async () => {
    if (!active) return
    try { await db.shelves.delete(active.id); setManaging(false); changeShelf('all') }
    catch (e) { setNote(errorMessage(e)) }
  }
  const exportFiles = async () => {
    setNote('Preparing backup…')
    try {
      const { exportBackup } = await import('./library/backup')
      const url = URL.createObjectURL(await exportBackup())
      const a = document.createElement('a'); a.href = url; a.download = 'shelfscape-backup.zip'; a.click()
      window.setTimeout(() => URL.revokeObjectURL(url),60000); setNote('Backup ready to save.')
    } catch (e) { setNote(errorMessage(e)) }
  }
  const restore = async (file: File) => {
    try { const { restoreBackup } = await import('./library/backup'); await restoreBackup(file); if (sample) changeShelf('all'); setNote('Backup restored.') }
    catch (e) { setNote(errorMessage(e)) }
  }
  const tabs: [View,string][] = [['all','All books'],...shelves.map(s => [s.id,s.name] as [View,string])]
  const sortOptions: [Sort,string][] = [['added','Date added'],['title','Title'],['author','Author']]
  const activeShelfLabel = sample ? 'Sample shelf' : active ? active.name : 'All books'
  const activeSortLabel = sortOptions.find(([id]) => id === sort)?.[1] ?? 'Date added'
  const pickTerm = pickQuery.trim().toLocaleLowerCase()
  const pickBooks = active ? books.filter(b => (b.title + ' ' + b.author).toLocaleLowerCase().includes(pickTerm)).sort((a,b) => a.title.localeCompare(b.title)) : []
  const backdropClose = (close: () => void) => (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target !== e.currentTarget || (!e.clientX && !e.clientY)) return
    const r = e.currentTarget.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
  }
  return <>
    <main hidden={!!reader || stats} className={styles.app} onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragOver(true) } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false) }}
      onDrop={e => { e.preventDefault(); setDragOver(false); void importFiles([...e.dataTransfer.files]) }}>
      <header className={styles.mast}>
        <button type="button" className={styles.wordmark} onClick={resetHome} aria-label="ShelfScape — Return to home screen" title="Return to home">
          <BookMark/><span>ShelfScape</span>
        </button>
        <div className={styles.mastTools}>
          <ThemeToggle className={styles.icon} size={20}/>
          <button className={styles.icon} title="Reading stats" aria-label="Reading stats" onClick={() => setStats(true)}><ChartBarIcon size={20} aria-hidden="true"/><span className={styles.srOnly}>Reading stats</span></button>
          <button className={styles.icon} title="Library tools" aria-label="Library tools" onClick={() => setTools(true)}><SlidersHorizontalIcon size={20} aria-hidden="true"/><span className={styles.srOnly}>Library tools</span></button>
        </div></header>
      <div className={styles.heading}>
        <div className={styles.titleRow}>
          <div className={styles.titleGroup}>
            <span className={styles.eyebrow}>{sample ? 'Curated Classics' : active ? 'Custom Shelf' : 'Personal Archive'} · {displayed.length} {displayed.length === 1 ? 'Volume' : 'Volumes'}</span>
            <h1>{sample ? 'Sample shelf' : active ? active.name : 'My library'}</h1>
          </div>
          <button className={styles.fab} disabled={busy} onClick={() => choose()}><PlusIcon size={18} weight="bold" aria-hidden="true"/>Import</button>
        </div>
        <div className={styles.controlDeck}>
        <div className={styles.shelfBar}>
          <nav className={styles.tabs} aria-label="Shelves">
            {tabs.map(([id,name]) => <button key={id} aria-current={shown === id ? 'page' : undefined} onClick={() => changeShelf(id)}>{name}</button>)}
          </nav>
          <div className={styles.menuAnchor}>
            <button ref={shelfMenuBtn} type="button" className={styles.shelfSelectBtn} aria-label="Choose shelf" aria-expanded={shelfMenuOpen}
              onClick={() => { setSortMenuOpen(false); setShelfMenuOpen(v => !v) }}>
              <StackIcon size={18} aria-hidden="true"/>
              <span>{activeShelfLabel}</span>
              <CaretDownIcon size={14} className={shelfMenuOpen ? styles.chevronOpen : ''} aria-hidden="true"/>
            </button>
            <OriginMenu open={shelfMenuOpen} anchorRef={shelfMenuBtn} onClose={() => setShelfMenuOpen(false)} label="Choose shelf" className={styles.dropdownMenu}>
              {tabs.map(([id,name]) => <button key={String(id)} type="button" className={styles.dropdownItem} aria-pressed={shown === id}
                onClick={() => { changeShelf(id); setShelfMenuOpen(false) }}>
                <span>{name}</span>{shown === id && <CheckIcon size={16} weight="bold" aria-hidden="true"/>}
              </button>)}
              <button type="button" className={styles.dropdownItem} aria-pressed={sample}
                onClick={() => { changeShelf('sample'); setShelfMenuOpen(false) }}>
                <span>Sample shelf</span>{sample && <CheckIcon size={16} weight="bold" aria-hidden="true"/>}
              </button>
              <div className={styles.dropdownDivider}/>
              <button type="button" className={`${styles.dropdownItem} ${styles.dropdownAction}`}
                onClick={() => { setShelfMenuOpen(false); setCreating(true) }}>
                <PlusIcon size={16} aria-hidden="true"/><span>New shelf</span>
              </button>
            </OriginMenu>
          </div>
          {creating ? <form className={styles.newShelfForm} onSubmit={createShelf} onKeyDown={e => { if (e.key === 'Escape') cancelCreate() }}>
            <input aria-label="Shelf name" placeholder="Shelf name" value={shelfName} maxLength={60} autoFocus onChange={e => setShelfName(e.target.value)}/>
            <button className={styles.primary} disabled={!shelfName.trim()}>Create</button>
            <button type="button" className={styles.ghost} onClick={cancelCreate}>Cancel</button>
          </form> : <button className={styles.newShelf} onClick={() => setCreating(true)}><PlusIcon size={16} aria-hidden="true"/>New shelf</button>}
        </div>
        <div className={styles.searchRow}><label className={styles.search}><MagnifyingGlassIcon size={18} aria-hidden="true"/>
          <input type="search" aria-label="Search by title or author" placeholder="Search by title or author…" value={query} onChange={e => setQuery(e.target.value)}/>
          {query && <button type="button" className={styles.searchClear} aria-label="Clear search" onClick={() => setQuery('')}><XIcon size={16} aria-hidden="true"/></button>}</label>
          <div className={styles.menuAnchor}>
            <button ref={sortMenuBtn} type="button" className={styles.sortBtn} aria-label={'Sort books: ' + activeSortLabel} aria-expanded={sortMenuOpen}
              onClick={() => { setShelfMenuOpen(false); setSortMenuOpen(v => !v) }}>
              <ArrowsDownUpIcon size={16} aria-hidden="true"/>
              <span>{activeSortLabel}</span>
              <CaretDownIcon size={14} className={sortMenuOpen ? styles.chevronOpen : ''} aria-hidden="true"/>
            </button>
            <OriginMenu open={sortMenuOpen} anchorRef={sortMenuBtn} onClose={() => setSortMenuOpen(false)} label="Sort books" className={`${styles.dropdownMenu} ${styles.dropdownRight}`}>
              {sortOptions.map(([id,label]) => <button key={id} type="button" className={styles.dropdownItem} aria-pressed={sort === id}
                onClick={() => { setSort(id); setSortMenuOpen(false) }}>
                <span>{label}</span>{sort === id && <CheckIcon size={16} weight="bold" aria-hidden="true"/>}
              </button>)}
            </OriginMenu>
          </div>
          {active && <button className={styles.secondary} onClick={() => setManaging(true)}><BooksIcon size={18} aria-hidden="true"/><span>Edit shelf</span></button>}</div>
        </div>
      </div>
      <Shelf key={homeReset} books={displayed} view={String(shown)} filter={query + '\n' + sort} reading={!!reader || stats} paused={tools || managing || creditsOpen || shelfMenuOpen || sortMenuOpen || busy || creating} onOpen={book => book.format ? setReader(book) : choose(book.id)}
        label={sample ? 'Sample shelf' : active ? active.name : 'All books'}>
        {!displayed.length && <div className={styles.empty}>
          {loaded && !query && !active && <img src={import.meta.env.BASE_URL + 'art/bookplate.jpg'} alt="" className={styles.bookplate}/>}
          <div className={styles.invitation}><h2>{query ? 'No matching books' : !loaded ? 'Opening your library…' : active ? 'Nothing on ' + active.name + ' yet' : 'A place for your books'}</h2>
            {loaded && <>
              <p>{query ? 'Try another title or author.' : active ? books.length ? 'Choose books from your library to keep here.' : 'Import PDFs and EPUBs to start this shelf.' : 'Bring your PDFs and EPUBs to the shelf.'}</p>
              {query ? <button className={styles.ghost} onClick={() => setQuery('')}>Clear search</button> :
              active ? books.length > 0 && <button className={styles.ghost} onClick={() => setManaging(true)}>Add books<CaretRightIcon size={16} aria-hidden="true"/></button> :
              <button className={styles.ghost} onClick={() => changeShelf('sample')}>Explore sample shelf<CaretRightIcon size={16} aria-hidden="true"/></button>}
            </>}</div>
        </div>}
      </Shelf>
      <div className={styles.foot}><span className={styles.footMeta}><span className={styles.footBadge}>{displayed.length} {displayed.length === 1 ? 'volume' : 'volumes'}</span><span>Stored privately on this device</span></span>
        {sample ? <button className={styles.secondary} onClick={() => changeShelf('all')}><CaretLeftIcon size={16} aria-hidden="true"/>My library</button> : books.length > 0 ? <button className={styles.secondary} onClick={() => changeShelf('sample')}>Explore sample shelf<CaretRightIcon size={16} aria-hidden="true"/></button> : <span className={styles.footBadge}>PDF &amp; EPUB</span>}</div>
      {results.length > 0 && <aside className={styles.results} aria-live="polite"><div><strong>{busy ? 'Importing books' : 'Import results'}</strong>
        {!busy && <button className={styles.icon} onClick={() => setResults([])} aria-label="Dismiss import results"><XIcon size={18} aria-hidden="true"/></button>}</div>
        {results.map((r,i) => <p key={i} className={r.failed ? styles.error : ''}>{r.name} · {r.message}
          {r.suggestion && <> · <button className={styles.inlineLink} onClick={() => void applySuggestion(i)}>Rename to “{r.suggestion}”</button></>}</p>)}</aside>}
      {note && !tools && <div role="status" className={styles.note}><span>{note}</span>
        <button type="button" className={styles.icon} aria-label="Dismiss message" onClick={() => setNote('')}><XIcon size={16} aria-hidden="true"/></button></div>}
      {dragOver && <div className={styles.drop}>Drop books to import</div>}
    </main>
    <input ref={fileInput} type="file" hidden multiple accept=".epub,.pdf" onChange={e => {
      const files = [...(e.target.files ?? [])]; e.target.value = ''; void importFiles(attach.current ? files.slice(0,1) : files,attach.current); attach.current = undefined
    }}/>
    <input ref={restoreInput} type="file" hidden accept=".zip" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f) }}/>
    <dialog ref={dialog} onClose={() => { setTools(false); setNote('') }} onClick={backdropClose(() => setTools(false))} className={styles.dialog}>
      <header><h2>Library tools</h2><button className={styles.icon} aria-label="Close library tools" onClick={() => setTools(false)}><XIcon size={20} aria-hidden="true"/></button></header>
      <h3>Library backup</h3><p>Save a copy of your books, shelves, reading positions, and bookmarks.</p>
      <div className={styles.actions}><button className={styles.secondary} onClick={exportFiles}>Export backup</button><button className={styles.secondary} onClick={() => restoreInput.current?.click()}>Restore backup</button></div>
      <h3>Appearance</h3>
      <div className={styles.themeSegment} role="group" aria-label="Theme">
        {([['system','System',DesktopIcon],['light','Light',SunIcon],['dark','Dark',MoonIcon]] as const).map(([id,label,Icon]) =>
          <button key={id} type="button" aria-pressed={theme === id} onClick={e => { setThemeWithInk(id as Theme, e.currentTarget) }}>
            <Icon size={16} weight={theme === id ? 'duotone' : 'regular'} aria-hidden="true"/><span>{label}</span>
          </button>)}
      </div>
      <h3>Device storage</h3><p>{persisted ? 'Persistent storage is enabled.' : 'Your browser manages storage on this device.'}</p>
      {!persisted && <button className={styles.secondary} onClick={() => persist().then(ok => setNote(ok ? 'Storage protected.' : 'Your browser manages this permission. Keep a backup.')).catch(e => setNote(errorMessage(e)))}>Request persistent storage</button>}
      <h3>Install ShelfScape</h3><p>On iPhone, open Safari’s Share menu and choose Add to Home Screen. On Android or desktop, choose Install app from the browser menu.</p>
      <div className={styles.creditsRow}>
        <button type="button" className={styles.inlineLink} onClick={() => { setTools(false); setCreditsOpen(true) }}>Sample book credits</button>
      </div>
      <p role="status" className={styles.dialogStatus}>{note}</p>
    </dialog>
    <dialog ref={creditsDialog} onClose={() => setCreditsOpen(false)} onClick={backdropClose(() => setCreditsOpen(false))} className={`${styles.dialog} ${styles.creditsDialog}`}>
      <header>
        <button type="button" className={styles.ghost} onClick={() => { setCreditsOpen(false); setTools(true) }}><CaretLeftIcon size={18} aria-hidden="true"/>Back</button>
        <h2>Sample book credits</h2>
        <button type="button" className={styles.icon} aria-label="Close credits" onClick={() => setCreditsOpen(false)}><XIcon size={20} aria-hidden="true"/></button>
      </header>
      <div className={styles.creditsBody}>
        {creditsText ? creditsText.split(/\n{2,}/).map((block, i) => {
          const lines = block.split('\n').filter(Boolean)
          if (lines.length > 1 && lines.every(l => l.includes(' — '))) {
            return <ul key={i} className={styles.creditsList}>{lines.map((line, j) => {
              const parts = line.split(' — ')
              const url = parts.find(p => p.startsWith('http'))
              const title = parts[0]
              const author = parts.length > 2 ? parts[1] : undefined
              return <li key={j}><strong>{title}</strong>{author && <span>{author}</span>}{url && <a href={url} target="_blank" rel="noreferrer">Project Gutenberg</a>}</li>
            })}</ul>
          }
          return <p key={i}>{block}</p>
        }) : <p>Loading credits…</p>}
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={() => { setCreditsOpen(false); setTools(true) }}><CaretLeftIcon size={16} aria-hidden="true"/>Library tools</button>
        <button type="button" className={styles.primary} onClick={() => setCreditsOpen(false)}>Done</button>
      </div>
    </dialog>
    <dialog ref={manageDialog} onClose={() => { setManaging(false); setConfirmDelete(false); setPickQuery('') }} onClick={backdropClose(() => setManaging(false))} className={styles.dialog} aria-label={active ? 'Edit ' + active.name : 'Edit shelf'}>
      {active && <>
        <header><h2>{active.name}</h2><button className={styles.icon} aria-label="Close shelf editor" onClick={() => setManaging(false)}><XIcon size={20} aria-hidden="true"/></button></header>
        <p className={styles.pickMeta}><span>Choose the books on this shelf. They stay in All books either way.</span><span>{members.size} selected</span></p>
        {books.length > 8 && <label className={styles.search}><MagnifyingGlassIcon size={18} aria-hidden="true"/>
          <input type="search" aria-label="Filter books" placeholder="Filter books" value={pickQuery} onChange={e => setPickQuery(e.target.value)}/>
          {pickQuery && <button type="button" className={styles.searchClear} aria-label="Clear filter" onClick={() => setPickQuery('')}><XIcon size={16} aria-hidden="true"/></button>}</label>}
        {pickBooks.length > 0 ? <ul className={styles.picks}>{pickBooks.map(b =>
          // Uncontrolled: the box flips at once instead of waiting for the database round trip.
          <li key={active.id + ':' + b.id}><label><input type="checkbox" defaultChecked={members.has(b.id)} onChange={e => {
            const on = e.target.checked
            withBooks(active.id,list => on ? [...new Set([...list,b.id])] : list.filter(x => x !== b.id)).catch(error => setNote(errorMessage(error)))
          }}/><span>{b.title}{b.author && <> <small>{b.author}</small></>}</span></label></li>)}</ul> :
          books.length > 0 ? <div className={styles.pickEmpty}><span>No books match “{pickQuery}”.</span>
            <button type="button" className={styles.ghost} onClick={() => setPickQuery('')}>Clear filter</button></div> :
          <p>Import books to add them here.</p>}
        <div className={styles.actions}>
          {confirmDelete ? <>
            <button type="button" className={styles.danger} onClick={() => void deleteShelf()}><TrashIcon size={18} aria-hidden="true"/>Confirm delete</button>
            <button type="button" className={styles.ghost} onClick={() => setConfirmDelete(false)}>Cancel</button>
          </> : <button type="button" className={styles.dangerGhost} onClick={() => setConfirmDelete(true)}><TrashIcon size={18} aria-hidden="true"/>Delete shelf</button>}
          <button type="button" className={styles.primary} onClick={() => setManaging(false)}>Done</button>
        </div>
      </>}
    </dialog>
    {stats && <Suspense fallback={<div className={styles.suspenseFallback} role="status">Opening stats…</div>}><StatsView books={[...books,...samples]} back={() => setStats(false)} onOpen={b => { setStats(false); setReader(b) }}/></Suspense>}
    {reader && <Suspense fallback={<div className={styles.suspenseFallback} role="status">Opening reader…</div>}><Reader book={reader} back={() => setReader(undefined)}/></Suspense>}
  </>
}
