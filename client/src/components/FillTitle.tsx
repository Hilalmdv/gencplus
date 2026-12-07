import { useEffect, useRef, useState, type CSSProperties } from 'react'

/**
 * Big two-line slogan whose outlined letters fill up one by one when it scrolls
 * into view ("doldur" means "fill"). Hovering a letter lifts it.
 */
export default function FillTitle({ lines, className = '' }: { lines: string[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setOn(true)
          io.disconnect()
        }
      },
      { threshold: 0.35 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  let n = 0 // running letter index for the stagger
  return (
    <div ref={ref} className={`fill-title ${on ? 'is-on' : ''} ${className}`} aria-label={lines.join(' ')} role="img">
      {lines.map((line, li) => (
        <span key={li} className={`fill-line fill-line-${li}`} aria-hidden>
          {line.split(' ').map((word, wi) => (
            <span key={wi} className="fill-word">
              {[...word].map((ch, ci) => (
                <span key={ci} className="fill-ch" data-ch={ch} style={{ '--d': n++ } as CSSProperties}>
                  {ch}
                </span>
              ))}
            </span>
          ))}
          {li === lines.length - 1 && (
            <span className="fill-plus" style={{ '--d': n } as CSSProperties}>
              +
            </span>
          )}
        </span>
      ))}
    </div>
  )
}
