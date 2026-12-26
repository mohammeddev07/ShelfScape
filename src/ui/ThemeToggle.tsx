import { Moon, Sun } from '@phosphor-icons/react'
import { toggleThemeWithInk, useResolvedTheme } from '../theme'
import './motion.css'
import s from './ui.module.css'

export interface ThemeToggleProps {
  className?: string
  size?: number
  label?: string
  onToggle?: (next: 'light' | 'dark') => void
}

export function ThemeToggle({ className, size = 18, label, onToggle }: ThemeToggleProps) {
  const mode = useResolvedTheme()
  const isDark = mode === 'dark'
  const text = label ?? (isDark ? 'Switch to light theme' : 'Switch to dark theme')

  return (
    <button
      type="button"
      className={className ? `${s.themeToggle} ${className}` : s.themeToggle}
      aria-label={text}
      aria-pressed={isDark}
      title={text}
      onClick={(e) => {
        const next = toggleThemeWithInk(e.currentTarget)
        onToggle?.(next)
      }}
    >
      <span className={s.themeToggleIcon} aria-hidden="true">
        {isDark ? <Sun size={size} weight="duotone" /> : <Moon size={size} weight="duotone" />}
      </span>
    </button>
  )
}
