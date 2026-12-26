import { useRef, useState } from 'react'
import { MagnifyingGlass, X } from '@phosphor-icons/react'
import './motion.css'
import s from './ui.module.css'

export interface ExpandableSearchProps {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  ariaLabel?: string
  className?: string
}

export function ExpandableSearch({
  value,
  onChange,
  placeholder = 'Search library…',
  ariaLabel = 'Search',
  className,
}: ExpandableSearchProps) {
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const expanded = focused || value.length > 0

  const openAndFocus = () => {
    setFocused(true)
    window.requestAnimationFrame(() => inputRef.current?.focus())
  }

  const merged = [s.searchShell, expanded ? s.searchShellExpanded : '', className]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={merged}>
      <button
        type="button"
        className={s.searchTrigger}
        aria-label={ariaLabel}
        aria-expanded={expanded}
        onClick={openAndFocus}
      >
        <MagnifyingGlass size={18} weight="bold" aria-hidden="true" />
      </button>
      <input
        ref={inputRef}
        type="search"
        className={s.searchInput}
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        tabIndex={expanded ? 0 : -1}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          if (!value) setFocused(false)
        }}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (value) {
              onChange('')
            } else {
              setFocused(false)
              inputRef.current?.blur()
            }
          }
        }}
      />
      {expanded && value.length > 0 && (
        <button
          type="button"
          className={s.searchClear}
          aria-label="Clear search"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange('')
            inputRef.current?.focus()
          }}
        >
          <X size={14} weight="bold" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
