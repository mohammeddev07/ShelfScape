import './motion.css'
import s from './ui.module.css'

export interface OdometerProps {
  value: string | number
  className?: string
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const

export function Odometer({ value, className }: OdometerProps) {
  const str = String(value)

  return (
    <span className={className ? `${s.odometer} ${className}` : s.odometer}>
      <span className={s.odometerSr}>{str}</span>
      {[...str].map((ch, idx) => {
        if (ch >= '0' && ch <= '9') {
          const digit = ch.charCodeAt(0) - 48
          return (
            <span key={`d-${idx}`} className={s.odometerWindow} aria-hidden="true">
              <span
                className={s.odometerStrip}
                style={{ transform: `translateY(-${digit * 10}%)` }}
              >
                {DIGITS.map((d) => (
                  <span key={d} className={s.odometerDigit}>
                    {d}
                  </span>
                ))}
              </span>
            </span>
          )
        }
        return (
          <span key={`s-${idx}`} className={s.odometerStatic} aria-hidden="true">
            {ch === ' ' ? '\u00A0' : ch}
          </span>
        )
      })}
    </span>
  )
}
