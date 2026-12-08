import { NotePencilIcon } from '@phosphor-icons/react'
import type { HighlightColor } from '../db'
import { COLORS, COLOR_ORDER } from './core'
import styles from '../App.module.css'

// Above the selection; below it on touch, clear of the native selection callout, unless there is no room.
export default function Toolbar({ rect,touch,onColor,onNote }: { rect: DOMRect; touch: boolean; onColor: (c: HighlightColor) => void; onNote: () => void }) {
  const below = touch ? rect.bottom + 130 < innerHeight : rect.top < 130   // 130: header or footer plus the toolbar
  const pad = Math.min(160,innerWidth / 2)
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    e.preventDefault()
    buttons[(i + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
  }
  return <div role="toolbar" aria-label="Highlight" className={styles.toolbar} onKeyDown={onKeyDown} onPointerDown={e => e.preventDefault()} style={{
    left:Math.min(innerWidth - pad,Math.max(pad,rect.left + rect.width / 2)),
    top:below ? Math.min(innerHeight - 124,rect.bottom + 10) : Math.max(120,rect.top - 10),transform:`translate(-50%,${below ? 0 : '-100%'})` }}>
    {COLOR_ORDER.map(c => <button key={c} aria-label={'Highlight ' + c + ', ' + COLORS[c].label} title={COLORS[c].label} onClick={() => onColor(c)}>
      <i style={{ background:COLORS[c].fill }}/></button>)}
    <button className={styles.ghost} onClick={onNote}><NotePencilIcon size={18} aria-hidden="true"/>Add note</button>
  </div>
}
