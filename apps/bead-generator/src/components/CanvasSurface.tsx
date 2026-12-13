import { useLayoutEffect, useRef } from 'react'

interface CanvasSurfaceProps {
  source: HTMLCanvasElement
  label: string
  className: string
  scale?: number
}

// Each preview owns its rendered canvas. Zoom changes CSS size only.
export function CanvasSurface({ source, label, className, scale = 1 }: CanvasSurfaceProps) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    source.className = className
    source.setAttribute('role', 'img')
    source.setAttribute('aria-label', label)
    source.style.width = source.width * scale + 'px'
    source.style.height = source.height * scale + 'px'
    if (source.parentElement !== host.current) host.current?.replaceChildren(source)
  }, [source, label, className, scale])

  return <div ref={host} style={{ display: 'contents' }} />
}
