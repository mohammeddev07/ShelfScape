import type { ReactNode } from 'react'
import './motion.css'
import s from './ui.module.css'

export interface SkeletonRevealProps {
  ready: boolean
  variant?: 'page' | 'cards' | 'stats'
  children: ReactNode
  className?: string
}

function SkeletonVariant({ variant }: { variant: 'page' | 'cards' | 'stats' }) {
  if (variant === 'cards') {
    return (
      <div className={s.skeletonCards}>
        <div className={`${s.skeletonBar} ${s.skeletonCard}`} />
        <div className={`${s.skeletonBar} ${s.skeletonCard}`} />
        <div className={`${s.skeletonBar} ${s.skeletonCard}`} />
      </div>
    )
  }

  if (variant === 'stats') {
    return (
      <div className={s.skeletonStats}>
        <div className={`${s.skeletonBar} ${s.skeletonStatTile}`} />
        <div className={`${s.skeletonBar} ${s.skeletonStatTile}`} />
        <div className={`${s.skeletonBar} ${s.skeletonStatTile}`} />
        <div className={`${s.skeletonBar} ${s.skeletonStatTile}`} />
      </div>
    )
  }

  return (
    <div className={s.skeletonPage}>
      <div className={`${s.skeletonBar} ${s.skeletonPageTitle}`} />
      <div className={`${s.skeletonBar} ${s.skeletonPageLine}`} style={{ width: '96%' }} />
      <div className={`${s.skeletonBar} ${s.skeletonPageLine}`} style={{ width: '100%' }} />
      <div className={`${s.skeletonBar} ${s.skeletonPageLine}`} style={{ width: '92%' }} />
      <div className={`${s.skeletonBar} ${s.skeletonPageLine}`} style={{ width: '78%' }} />
      <div className={s.skeletonPageGap} />
      <div className={`${s.skeletonBar} ${s.skeletonPageLine}`} style={{ width: '98%' }} />
      <div className={`${s.skeletonBar} ${s.skeletonPageLine}`} style={{ width: '94%' }} />
      <div className={`${s.skeletonBar} ${s.skeletonPageLine}`} style={{ width: '64%' }} />
    </div>
  )
}

export function SkeletonReveal({
  ready,
  variant = 'page',
  children,
  className,
}: SkeletonRevealProps) {
  return (
    <div
      className={className ? `${s.skeletonContainer} ${className}` : s.skeletonContainer}
      aria-busy={!ready}
    >
      <div
        className={ready ? `${s.skeletonLayer} ${s.skeletonLayerHidden}` : s.skeletonLayer}
        aria-hidden="true"
      >
        <SkeletonVariant variant={variant} />
      </div>
      <div className={ready ? `${s.skeletonContent} ${s.skeletonContentReady}` : s.skeletonContent}>
        {children}
      </div>
    </div>
  )
}
