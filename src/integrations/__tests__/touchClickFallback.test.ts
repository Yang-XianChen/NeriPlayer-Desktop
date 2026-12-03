// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installTouchClickFallback } from '@/integrations/touchClickFallback'

type Point = [id: number, x: number, y: number]

let release: (() => void) | null = null
let clock = 0

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})

afterEach(() => {
  release?.()
  release = null
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function advance(ms: number): void {
  clock += ms
  vi.advanceTimersByTime(ms)
}

function dispatchTouch(target: Element, type: string, touches: Point[], changed: Point[]): void {
  const event = new Event(type, { bubbles: true, cancelable: true })
  const toTouch = ([id, x, y]: Point) => ({ identifier: id, clientX: x, clientY: y })
  Object.defineProperty(event, 'touches', { value: touches.map(toTouch) })
  Object.defineProperty(event, 'changedTouches', { value: changed.map(toTouch) })
  target.dispatchEvent(event)
}

function setup(): { button: HTMLButtonElement; clicks: () => number } {
  const button = document.createElement('button')
  document.body.append(button)
  let count = 0
  button.addEventListener('click', () => {
    count += 1
  })
  release = installTouchClickFallback()
  return { button, clicks: () => count }
}

describe('installTouchClickFallback', () => {
  it('does not duplicate a click that WebKit already synthesized', () => {
    const { button, clicks } = setup()
    dispatchTouch(button, 'touchstart', [[1, 10, 10]], [[1, 10, 10]])
    advance(10)
    dispatchTouch(button, 'touchend', [], [[1, 10, 10]])
    button.click()
    advance(200)
    expect(clicks()).toBe(1)
  })

  it('synthesizes a click when none arrives', () => {
    const { button, clicks } = setup()
    dispatchTouch(button, 'touchstart', [[1, 10, 10]], [[1, 10, 10]])
    advance(10)
    dispatchTouch(button, 'touchend', [], [[1, 10, 10]])
    advance(200)
    expect(clicks()).toBe(1)
  })

  it('ignores the stale touch left behind by a stolen gesture', () => {
    const { button, clicks } = setup()
    // 三指按下后序列被合成器夺走：三个触点都没有收到结束事件
    dispatchTouch(button, 'touchstart', [[1, 100, 100], [2, 200, 200], [3, 300, 300]], [[1, 100, 100], [2, 200, 200], [3, 300, 300]])
    advance(1200)
    // 之后单指点按，幽灵触点 3 仍在 touches 里
    dispatchTouch(button, 'touchstart', [[3, 300, 300], [4, 10, 10]], [[4, 10, 10]])
    advance(20)
    dispatchTouch(button, 'touchend', [[3, 300, 300]], [[4, 10, 10]])
    advance(200)
    expect(clicks()).toBe(1)
  })

  it('does not fire after a drag', () => {
    const { button, clicks } = setup()
    dispatchTouch(button, 'touchstart', [[1, 10, 10]], [[1, 10, 10]])
    advance(10)
    dispatchTouch(button, 'touchmove', [[1, 10, 60]], [[1, 10, 60]])
    dispatchTouch(button, 'touchend', [], [[1, 10, 60]])
    advance(200)
    expect(clicks()).toBe(0)
  })

  it('does not fire for a real two-finger gesture', () => {
    const { button, clicks } = setup()
    dispatchTouch(button, 'touchstart', [[1, 10, 10]], [[1, 10, 10]])
    advance(20)
    dispatchTouch(button, 'touchstart', [[1, 10, 10], [2, 40, 40]], [[2, 40, 40]])
    advance(20)
    dispatchTouch(button, 'touchend', [[1, 10, 10]], [[2, 40, 40]])
    dispatchTouch(button, 'touchend', [], [[1, 10, 10]])
    advance(200)
    expect(clicks()).toBe(0)
  })

  it('does not fire after a long press', () => {
    const { button, clicks } = setup()
    dispatchTouch(button, 'touchstart', [[1, 10, 10]], [[1, 10, 10]])
    advance(700)
    dispatchTouch(button, 'touchend', [], [[1, 10, 10]])
    advance(200)
    expect(clicks()).toBe(0)
  })
})
