// WebKitGTK 的触摸序列被合成器夺走时（GNOME 三指切工作区），页面会残留一份「幽灵触点」：
// 之后每次单指点击在 WebKit 看来都属于多指手势，于是不再合成 click——界面能滚动，按钮却全部失效，
// 而且这个状态会一直持续到进程重启（残留只在 UI 进程里，JS 无法清除）。
// 这里在 touchend 之后检查 click 是否真的到达；没到就按触点位置补发一次点击。
// 只在幽灵触点存在时才介入：正常点击、拖动、多指手势都不会触发补发。
import { createLogger } from '@/utils/logger'

const log = createLogger('touch-fallback')

/** 触点静止超过这个时间、且已存在足够久，才按幽灵触点处理 */
const GHOST_IDLE_MS = 800
const GHOST_MIN_AGE_MS = 1000
/** 一次点击允许的最大位移与时长 */
const TAP_MAX_MOVE_PX = 10
const TAP_MAX_DURATION_MS = 600
/** 等真实 click 的宽限期，超时才补发 */
const CLICK_GRACE_MS = 150

interface TrackedTouch {
  startAt: number
  lastMoveAt: number
}

interface TapCandidate {
  identifier: number
  x: number
  y: number
  startedAt: number
  target: Element | null
}

function clock(): number {
  return performance.now()
}

function matchesEditable(element: Element): boolean {
  return element.matches('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
}

function activate(element: Element, x: number, y: number): void {
  if (element instanceof HTMLElement) {
    // click() 不会让输入类控件获得焦点，单独补一次
    if (matchesEditable(element)) element.focus({ preventScroll: true })
    element.click()
    return
  }
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 }))
}

export function installTouchClickFallback(target: Window = window): () => void {
  const active = new Map<number, TrackedTouch>()
  let lastClickAt = Number.NEGATIVE_INFINITY
  let candidate: TapCandidate | null = null
  let ignoresGhosts = false

  const isGhost = (identifier: number): boolean => {
    const tracked = active.get(identifier)
    if (!tracked) return false
    const now = clock()
    return now - tracked.startAt >= GHOST_MIN_AGE_MS && now - tracked.lastMoveAt >= GHOST_IDLE_MS
  }

  const onClick = (): void => {
    lastClickAt = clock()
  }

  const onTouchStart = (event: TouchEvent): void => {
    const startedAt = clock()
    for (const touch of Array.from(event.changedTouches)) {
      active.set(touch.identifier, { startAt: startedAt, lastMoveAt: startedAt })
    }
    if (event.changedTouches.length !== 1) {
      candidate = null
      ignoresGhosts = false
      return
    }
    const touch = event.changedTouches[0]
    const others = Array.from(event.touches).filter(item => item.identifier !== touch.identifier)
    // 只有「其余触点是幽灵」时才把这次单指按下当成独立点击，真实多指手势不受影响
    ignoresGhosts = others.length > 0 && others.every(item => isGhost(item.identifier))
    candidate = {
      identifier: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
      startedAt,
      target: event.target instanceof Element ? event.target : null,
    }
  }

  const onTouchMove = (event: TouchEvent): void => {
    const now = clock()
    for (const touch of Array.from(event.changedTouches)) {
      const tracked = active.get(touch.identifier)
      if (tracked) tracked.lastMoveAt = now
    }
  }

  const onTouchEnd = (event: TouchEvent): void => {
    const pending = candidate
    const ghostTolerant = ignoresGhosts
    candidate = null
    ignoresGhosts = false
    for (const touch of Array.from(event.changedTouches)) active.delete(touch.identifier)
    if (!pending) return
    const finished = Array.from(event.changedTouches).find(touch => touch.identifier === pending.identifier)
    if (!finished) return
    // 还有其他手指按着：真实的多指手势，不补发（幽灵触点除外）
    if (event.touches.length > 0 && !ghostTolerant) return
    const endedAt = clock()
    if (endedAt - pending.startedAt > TAP_MAX_DURATION_MS) return
    if (Math.hypot(finished.clientX - pending.x, finished.clientY - pending.y) > TAP_MAX_MOVE_PX) return

    const { x, y, target: startTarget } = { x: finished.clientX, y: finished.clientY, target: pending.target }
    window.setTimeout(() => {
      if (lastClickAt >= endedAt) return
      const element = startTarget ?? document.elementFromPoint(x, y)
      if (!element) return
      log.info('synthesizing click after a stolen touch sequence', { x: Math.round(x), y: Math.round(y) })
      activate(element, x, y)
    }, CLICK_GRACE_MS)
  }

  const onTouchCancel = (event: TouchEvent): void => {
    candidate = null
    ignoresGhosts = false
    for (const touch of Array.from(event.changedTouches)) active.delete(touch.identifier)
  }

  const capture: AddEventListenerOptions = { capture: true, passive: true }
  target.addEventListener('touchstart', onTouchStart, capture)
  target.addEventListener('touchmove', onTouchMove, capture)
  target.addEventListener('touchend', onTouchEnd, capture)
  target.addEventListener('touchcancel', onTouchCancel, capture)
  target.addEventListener('click', onClick, capture)
  return () => {
    target.removeEventListener('touchstart', onTouchStart, capture)
    target.removeEventListener('touchmove', onTouchMove, capture)
    target.removeEventListener('touchend', onTouchEnd, capture)
    target.removeEventListener('touchcancel', onTouchCancel, capture)
    target.removeEventListener('click', onClick, capture)
  }
}
