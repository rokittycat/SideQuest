export default function HypeStars({ level, className = '' }: { level: number; className?: string }) {
  return (
    <span className={`tracking-tight ${className}`} aria-label={`Hype level ${level} of 5`}>
      {Array.from({ length: 5 }, (_, i) => (
        <span key={i} className={i < level ? 'text-warn' : 'text-white/20'}>
          ★
        </span>
      ))}
    </span>
  )
}
