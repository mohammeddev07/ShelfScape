import './motion.css'
import s from './ui.module.css'

export interface CheckmarkDrawProps {
  size?: number
  className?: string
  color?: string
}

export function CheckmarkDraw({ size = 20, className, color = 'currentColor' }: CheckmarkDrawProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className ? `${s.checkmarkSvg} ${className}` : s.checkmarkSvg}
    >
      <circle
        cx="12"
        cy="12"
        r="9.5"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        className={s.checkmarkCircle}
      />
      <path
        d="M7.6 12.4L10.6 15.4L16.7 9.2"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={s.checkmarkTick}
      />
    </svg>
  )
}
