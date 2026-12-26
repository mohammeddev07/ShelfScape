import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CheckmarkDraw } from './CheckmarkDraw'
import './motion.css'
import s from './ui.module.css'

export interface ProgressButtonProps {
  onAction: () => Promise<void> | void
  children: ReactNode
  doneLabel?: string
  className?: string
  disabled?: boolean
  title?: string
  'aria-label'?: string
}

type Phase = 'idle' | 'running' | 'done' | 'error'

export function ProgressButton({
  onAction,
  children,
  doneLabel = 'Done',
  className,
  disabled,
  title,
  'aria-label': ariaLabel,
}: ProgressButtonProps) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState(0)
  const timers = useRef<number[]>([])

  const clearTimers = () => {
    for (const id of timers.current) window.clearTimeout(id)
    timers.current = []
  }

  useEffect(() => clearTimers, [])

  const schedule = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms)
    timers.current.push(id)
  }

  const handleClick = async () => {
    if (disabled || phase !== 'idle') return
    clearTimers()
    setPhase('running')
    setProgress(0.18)

    // Smoothly advance progress while the async action runs
    schedule(() => setProgress((p) => (p < 0.56 ? 0.56 : p)), 120)
    schedule(() => setProgress((p) => (p < 0.84 ? 0.84 : p)), 340)

    const started = performance.now()
    try {
      await onAction()
      const elapsed = performance.now() - started
      const minBarMs = 260
      if (elapsed < minBarMs) {
        await new Promise<void>((r) => schedule(r, minBarMs - elapsed))
      }
      setProgress(1)
      schedule(() => {
        setPhase('done')
        schedule(() => {
          setPhase('idle')
          setProgress(0)
        }, 1600)
      }, 150)
    } catch {
      clearTimers()
      setPhase('error')
      schedule(() => {
        setPhase('idle')
        setProgress(0)
      }, 900)
    }
  }

  const stateClass =
    phase === 'running'
      ? s.progressBtnRunning
      : phase === 'done'
        ? s.progressBtnDone
        : phase === 'error'
          ? s.progressBtnError
          : ''

  const merged = [s.progressBtn, stateClass, className].filter(Boolean).join(' ')

  return (
    <button
      type="button"
      className={merged}
      disabled={disabled || phase === 'running'}
      aria-busy={phase === 'running'}
      aria-label={ariaLabel}
      title={title}
      onClick={handleClick}
    >
      {phase === 'running' ? (
        <span
          className={s.progressTrack}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <span
            className={s.progressFill}
            style={{ transform: `scaleX(${progress})` }}
          >
            <span className={s.progressFillShimmer} />
          </span>
        </span>
      ) : phase === 'done' ? (
        <>
          <CheckmarkDraw size={18} />
          <span>{doneLabel}</span>
        </>
      ) : phase === 'error' ? (
        <span>Failed</span>
      ) : (
        children
      )}
    </button>
  )
}
