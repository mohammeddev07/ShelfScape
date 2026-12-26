import { useEffect, useState } from 'react'

export interface TextDecodeProps {
  text: string
  as?: 'h1' | 'h2' | 'h3' | 'span'
  className?: string
  duration?: number
}

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789·—'

export function TextDecode({
  text,
  as: Tag = 'span',
  className,
  duration = 380,
}: TextDecodeProps) {
  const [frame, setFrame] = useState<{ target: string; value: string } | null>(null)

  useEffect(() => {
    const reduced =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced || duration <= 0 || text.length === 0) {
      return
    }

    let rafId = 0
    const start = performance.now()
    let lastSwap = 0
    let seed = text.length * 17 + 3

    const nextGlyph = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return GLYPHS[seed % GLYPHS.length]
    }

    const tick = (now: number) => {
      const elapsed = now - start
      const progress = Math.min(1, elapsed / duration)
      if (progress >= 1) {
        setFrame({ target: text, value: text })
        return
      }

      if (now - lastSwap >= 32) {
        lastSwap = now
        const locked = Math.floor(progress * text.length)
        let out = ''
        for (let i = 0; i < text.length; i++) {
          const ch = text[i]
          if (i < locked || ch === ' ' || ch === '\n' || ch === '\t') {
            out += ch
          } else {
            out += nextGlyph()
          }
        }
        setFrame({ target: text, value: out })
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(rafId)
  }, [text, duration])

  const display = frame && frame.target === text ? frame.value : text

  return (
    <Tag className={className} aria-label={text}>
      {display}
    </Tag>
  )
}
