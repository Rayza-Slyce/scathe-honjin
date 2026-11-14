import { useId } from 'react'

// Six long blades with deep semicircular recesses, traced as geometry rather
// than a bitmap. The centre subpath is an actual transparent aperture.
const point = (radius: number, angle: number) => [
  24 + radius * Math.cos(angle), 24 + radius * Math.sin(angle),
]
const coords = (p: number[]) => p.map(n => n.toFixed(3)).join(' ')
const outline = Array.from({ length: 6 }, (_, i) => {
  const angle = -i * Math.PI / 3
  const middle = angle - Math.PI / 6
  const centre = point(12, middle)
  const tangent = [-Math.sin(middle), Math.cos(middle)]
  const start = centre.map((n, j) => n + tangent[j] * 3.25)
  const end = centre.map((n, j) => n - tangent[j] * 3.25)
  return `${i === 0 ? 'M' : 'L'}${coords(point(23, angle))} L${coords(start)} A3.25 3.25 0 0 1 ${coords(end)}`
}).join(' ') + ' Z M27.4 24 A3.4 3.4 0 1 0 20.6 24 A3.4 3.4 0 1 0 27.4 24 Z'

export default function NinjaStar({ filled = false }: { filled?: boolean }) {
  const gradient = `ninja-steel-${useId().replace(/:/g, '')}`
  return (
    <svg className="ninja-star" viewBox="0 0 48 48" width="28" height="28" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--ninja-highlight, #f1f5f7)" />
          <stop offset=".32" stopColor="#a7b1b8" />
          <stop offset=".52" stopColor="#d7dfe4" />
          <stop offset=".8" stopColor="#6a7883" />
          <stop offset="1" stopColor="#c2cdd5" />
        </linearGradient>
      </defs>
      <path d={outline} fill={filled ? `url(#${gradient})` : 'none'} fillRule="evenodd"
        stroke="var(--ninja-outline, var(--text-secondary-strong))" strokeWidth={filled ? .7 : 1.35} strokeLinejoin="round" />
      {filled && <g>
        {Array.from({ length: 6 }, (_, i) => (
          <g key={i} transform={`rotate(${i * 60} 24 24)`}>
            <path d="M47 24 36.017 20.815 37.3 21.65 44.3 24Z" fill="#fff" opacity=".55" />
            <path d="M47 24 36.017 27.185 37.3 26.4 44.3 24Z" fill="#17232b" opacity=".48" />
          </g>
        ))}
        <circle cx="24" cy="24" r="3.8" fill="none" stroke="#42535e" strokeWidth=".7" opacity=".6" />
      </g>}
    </svg>
  )
}
