import { useEffect, useMemo, useState } from 'react'
import { liveQuery } from 'dexie'
import { db, type Book, type Session, type Progress } from '../db'
import { formatDuration, summarize } from './core'
import { CaretLeftIcon } from '@phosphor-icons/react'
import { Odometer, SkeletonReveal, TextDecode } from '../ui'
import styles from '../App.module.css'

const useLive = <T,>(query: () => Promise<T[]>): [T[], boolean] => {
  const [state, setState] = useState<{ rows: T[]; ready: boolean }>({ rows: [], ready: false })
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: rows => setState({ rows, ready: true }),
      error: () => setState(prev => ({ ...prev, ready: true })),
    })
    return () => sub.unsubscribe()
  }, [query])
  return [state.rows, state.ready]
}
const loadSessions = () => db.sessions.toArray(), loadProgress = () => db.progress.toArray()
const short = (day: string) => new Date(day + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export default function StatsView({ books, back, onOpen }: { books: Book[]; back: () => void; onOpen?: (book: Book) => void }) {
  const [sessions, sessionsReady]: [Session[], boolean] = useLive(loadSessions)
  const [progress, progressReady]: [Progress[], boolean] = useLive(loadProgress)
  const ready = sessionsReady && progressReady
  const [now] = useState(Date.now), s = useMemo(() => summarize(sessions, progress, now), [sessions, progress, now])
  const [activeDay, setActiveDay] = useState<string>()
  const byId = useMemo(() => new Map(books.map(b => [b.id, b])), [books])
  const chartTotal = s.dailyMs.reduce((a, d) => a + d.ms, 0)
  const max = Math.max(...s.dailyMs.map(d => d.ms), 1)
  const figures: [string, string][] = [
    ['This week', formatDuration(s.weekMs)], ['Reading speed', s.wpm === null ? '—' : `${s.wpm} wpm`],
    ['Streak', `${s.streakDays} ${s.streakDays === 1 ? 'day' : 'days'}`], ['Completed', s.started ? `${s.finished} of ${s.started} ${s.started === 1 ? 'book' : 'books'}` : '—'],
  ]
  return <section className={styles.stats} onKeyDown={e => { if (e.key === 'Escape') back() }}>
    <header className={styles.statsHeader}><button className={styles.ghost} autoFocus onClick={back}><CaretLeftIcon size={18} aria-hidden="true"/>Library</button></header>
    <TextDecode as="h1" text="Reading stats" />
    <SkeletonReveal ready={ready} variant="stats">
      <dl className={styles.figures}>{figures.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><Odometer value={v} /></dd></div>)}</dl>
      <h2>Last 14 days</h2>
      <div className={styles.chart} role="img" aria-label={`Reading time per day over the last 14 days, ${formatDuration(chartTotal)} in total`}>
        <span className={styles.chartMax} aria-hidden="true">{chartTotal > 0 ? formatDuration(max) : '0 min'}</span>
        <div className={styles.bars}>{s.dailyMs.map(d =>
          <button key={d.day} type="button" data-tip={`${short(d.day)} · ${formatDuration(d.ms)}`} data-active={activeDay === d.day || undefined}
            aria-label={`${d.day}: ${formatDuration(d.ms)}`} onClick={() => setActiveDay(cur => cur === d.day ? undefined : d.day)} onBlur={() => setActiveDay(undefined)}>
            <b style={{ height: d.ms ? `${Math.max(d.ms / max * 100, 3)}%` : 0 }}/></button>)}</div>
        <div className={styles.chartDays} aria-hidden="true"><span>{short(s.dailyMs[0].day)}</span><span>Today</span></div>
        {chartTotal === 0 && <p className={styles.chartEmpty}>No reading recorded in the last 14 days.</p>}
      </div>
      <ul className={styles.srOnly} aria-label="Reading time per day">{s.dailyMs.map(d => <li key={d.day}>{short(d.day)} · {formatDuration(d.ms)}</li>)}</ul>
      <h2>Books</h2>
      {!s.books.length ? <p className={styles.statsEmpty}>Open a book to start tracking your reading.</p> :
        <ul className={styles.statBooks}>{s.books.map(b => {
          const book = byId.get(b.id)
          return <li key={b.id}>
            <div className={styles.statBookHead}><strong>{book?.title ?? 'Removed book'}</strong>
              {book?.format && onOpen && <button type="button" className={`${styles.ghost} ${styles.statBookOpen}`} onClick={() => onOpen(book)}>Open</button>}</div>
            <progress value={b.fraction} max={1} aria-label="Progress"/><span><Odometer value={`${Math.round(b.fraction * 100)}%`} /></span>
            <small>{formatDuration(b.ms)} · {b.wpm === null ? '—' : `${b.wpm} wpm`}{b.finished && <em> · Finished</em>}</small></li>
        })}</ul>}
    </SkeletonReveal>
  </section>
}
