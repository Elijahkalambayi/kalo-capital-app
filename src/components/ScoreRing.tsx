import { useEffect, useId, useState, type CSSProperties } from 'react'

/** Circular 0–100 score gauge (same design as the marketing site's ScoreRing). */
export function ScoreRing({ value, size = 180, stroke = 10, sub = 'out of 100', ticks = true, label = 'Trust Score' }: { value: number; size?: number; stroke?: number; sub?: string; ticks?: boolean; label?: string }) {
  const id = useId().replace(/:/g, '')
  const [on, setOn] = useState(false)
  useEffect(() => {
    const t = requestAnimationFrame(() => setOn(true))
    return () => cancelAnimationFrame(t)
  }, [])
  const r = (size - stroke) / 2 - (ticks ? 8 : 0)
  const c = 2 * Math.PI * r
  const offset = c * (1 - value / 100)
  const cx = size / 2
  return (
    <div className={`ring ${on ? 'is-visible' : ''}`} style={{ width: size, height: size, '--c': c, '--o': offset } as CSSProperties} data-testid="score-ring">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label}: ${value} out of 100`}>
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--accent-hi)" />
            <stop offset="100%" stopColor="var(--accent)" />
          </linearGradient>
        </defs>
        {ticks &&
          Array.from({ length: 60 }).map((_, i) => {
            const a = (i / 60) * Math.PI * 2 - Math.PI / 2
            const r1 = size / 2 - 2
            const r2 = size / 2 - (i % 5 === 0 ? 7 : 5)
            return <line key={i} x1={cx + Math.cos(a) * r1} y1={cx + Math.sin(a) * r1} x2={cx + Math.cos(a) * r2} y2={cx + Math.sin(a) * r2} className={i / 60 < value / 100 ? 'ring__tick ring__tick--on' : 'ring__tick'} />
          })}
        <circle cx={cx} cy={cx} r={r} className="ring__track" strokeWidth={stroke} fill="none" />
        <circle cx={cx} cy={cx} r={r} className="ring__arc" stroke={`url(#g${id})`} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} transform={`rotate(-90 ${cx} ${cx})`} />
      </svg>
      <div className="ring__center">
        <span className="ring__value tnum" style={{ fontSize: size * 0.2 }} data-testid="score-value">{value}</span>
        <span className="ring__sub">{sub}</span>
      </div>
    </div>
  )
}

export function MiniRing({ value, size = 44 }: { value: number; size?: number }) {
  const r = 18
  const c = 2 * Math.PI * r
  return (
    <span className="mini-ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 44 44" width={size} height={size} aria-hidden="true">
        <circle cx="22" cy="22" r={r} fill="none" stroke="rgba(245,245,242,.12)" strokeWidth="3.5" />
        <circle cx="22" cy="22" r={r} fill="none" stroke="var(--accent-hi)" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${(c * value) / 100} 200`} transform="rotate(-90 22 22)" />
      </svg>
      <span className="tnum">{value}</span>
    </span>
  )
}
