import paths from './logoPaths.json'

/** Kalō / CAPITAL wordmark, shared with the marketing site (outlined Inter paths). */
export function Logo({ height = 34, className = '', title = 'Kalō Capital' }: { height?: number; className?: string; title?: string }) {
  const [, , w, h] = paths.viewBox.split(' ').map(Number)
  return (
    <svg className={`logo ${className}`} viewBox={paths.viewBox} height={height} width={(height * w) / h} role="img" aria-label={title} fill="currentColor">
      <path d={paths.kalo} />
      <path d={paths.capital} />
    </svg>
  )
}
