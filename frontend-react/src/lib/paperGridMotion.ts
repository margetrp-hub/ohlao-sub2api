export const ambientCells = [
  { left: '32px', top: '224px', phase: '-2s', period: '17s' },
  { left: '96px', top: '288px', phase: '-9s', period: '21s' },
  { right: '32px', top: '576px', phase: '-13s', period: '23s' },
  { right: '96px', top: '512px', phase: '-5s', period: '19s' }
]

export function mountPaperGrid(root: HTMLElement, surface: HTMLElement, interactive = true) {
// Each tile stays on its own grid coordinate. Only its lift/opacity changes.
const tiles = new Map<string, { element: HTMLElement; energy: number; target: number; delay: number }>()

let raf = 0, clear: ReturnType<typeof setTimeout> | undefined
const media = matchMedia('(prefers-reduced-motion: no-preference)')
const finePointer = matchMedia('(hover: hover) and (pointer: fine)')
let enabled = false
let pointer: { x: number; y: number } | null = null
let dirty = false, previous = 0
let cachedBounds: { left: number; top: number } | null = null
let scrollMuteUntil = 0
function invalidateBounds() { cachedBounds = null }
function onScroll() { scrollMuteUntil = performance.now() + 140 }
function reset() {
  if (raf) cancelAnimationFrame(raf)
  if (clear) clearTimeout(clear)
  clear = undefined
  raf = 0; previous = 0; pointer = null; dirty = false
  for (const tile of tiles.values()) tile.element.remove()
  tiles.clear()
  root?.classList.remove('is-hovering')
}
function schedule() { if (!raf) raf = requestAnimationFrame(animate) }
function settle() {
  if (clear) clearTimeout(clear)
  clear = undefined; pointer = null; dirty = true
  root?.classList.remove('is-hovering')
  if (enabled && tiles.size) schedule()
  else reset()
}
function targets() {
  for (const tile of tiles.values()) tile.target = 0
  if (!pointer || !surface) return
  const col = Math.floor(pointer.x / 32), row = Math.floor(pointer.y / 32)
  for (let y = row - 1; y <= row + 1; y++) {
    for (let x = col - 1; x <= col + 1; x++) {
      const distance = Math.hypot(x * 32 + 16 - pointer.x, y * 32 + 16 - pointer.y)
      if (distance >= 58 || x < 0 || y < 0) continue
      const falloff = 1 - distance / 58
      const target = falloff * falloff * (3 - 2 * falloff)
      const key = `${x},${y}`
      let tile = tiles.get(key)
      if (!tile) {
        // Bound the fading trail even after a fast pointer sweep.
        if (tiles.size >= 32) {
          const oldest = [...tiles].sort((a, b) => a[1].energy - b[1].energy)[0]!
          oldest[1].element.remove(); tiles.delete(oldest[0])
        }
        const element = document.createElement('i')
        element.dataset.tone = String((x * 3 + y) % 3)
        element.style.left = `${x * 32}px`; element.style.top = `${y * 32}px`
        surface.appendChild(element)
        tile = { element, energy: 0, target: 0, delay: distance * 1.4 }; tiles.set(key, tile)
      }
      tile.target = target
    }
  }
}
function animate(now: number) {
  raf = 0
  if (!enabled) { reset(); return }
  const elapsed = previous ? Math.min(now - previous, 48) : 16
  previous = now
  if (dirty) { targets(); dirty = false }
  let moving = false
  for (const [key, tile] of tiles) {
    if (tile.delay > 0 && tile.target > 0) { tile.delay -= elapsed; moving = true; continue }
    // Ease from the current height; entering a new cell never moves its neighbour.
    const time = tile.target > tile.energy ? 120 + (1 - tile.target) * 140 : 480
    tile.energy += (tile.target - tile.energy) * (1 - Math.exp(-elapsed / time))
    if (!tile.target && tile.energy < .003) {
      tile.element.remove(); tiles.delete(key); continue
    }
    tile.element.style.opacity = Math.min(.92, tile.energy * 1.65).toFixed(3)
    tile.element.style.setProperty('--lift', tile.energy.toFixed(3))
    tile.element.style.transform = `translate3d(${(-tile.energy * 4).toFixed(2)}px,${(-tile.energy * 5).toFixed(2)}px,0)`
    moving ||= Math.abs(tile.target - tile.energy) > .003
  }
  if (moving) schedule()
  else previous = 0
}
function move(event: PointerEvent) {
  if (!enabled || !finePointer?.matches || event.pointerType === 'touch') return
  if (scrollMuteUntil && performance.now() < scrollMuteUntil) return
  if (!cachedBounds) {
    const rect = root.getBoundingClientRect()
    cachedBounds = { left: rect.left, top: rect.top }
  }
  pointer = { x: event.clientX - cachedBounds.left, y: event.clientY - cachedBounds.top }
  dirty = true
  root?.classList.add('is-hovering')
  if (clear) clearTimeout(clear)
  clear = setTimeout(settle, 2200)
  schedule()
}
function update() {
  enabled = interactive && !!media?.matches && !document.hidden
  root?.classList.toggle('has-motion', enabled)
  if (!enabled || !finePointer?.matches) reset()
}

  update(); media.addEventListener('change', update)
  finePointer.addEventListener('change', update)
  window.addEventListener('pointermove', move, { passive: true })
  window.addEventListener('scroll', onScroll, { passive: true, capture: true })
  window.addEventListener('resize', invalidateBounds, { passive: true })
  window.addEventListener('blur', settle)
  document.addEventListener('pointerleave', settle)
  document.addEventListener('visibilitychange', update)
return {
  setInteractive(value: boolean) { interactive = value; update() },
  destroy() {
  reset()
  media?.removeEventListener('change', update)
  finePointer?.removeEventListener('change', update)
  window.removeEventListener('pointermove', move)
  window.removeEventListener('scroll', onScroll, true)
  window.removeEventListener('resize', invalidateBounds)
  window.removeEventListener('blur', settle)
  document.removeEventListener('pointerleave', settle); document.removeEventListener('visibilitychange', update)
  }
}
}
