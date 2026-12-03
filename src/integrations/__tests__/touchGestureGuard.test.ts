// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { installTouchGestureGuard } from '@/integrations/touchGestureGuard'

let release: (() => void) | null = null

afterEach(() => {
  release?.()
  release = null
})

// happy-dom 没有 TouchEvent，这里只补上守卫读取的 touches 字段
function touch(type: string, fingers: number): Event {
  const event = new Event(type, { cancelable: true, bubbles: true })
  Object.defineProperty(event, 'touches', {
    value: Array.from({ length: fingers }, (_, index) => ({ identifier: index })),
  })
  document.body.dispatchEvent(event)
  return event
}

describe('installTouchGestureGuard', () => {
  it('cancels two-finger and multi-finger touch gestures', () => {
    release = installTouchGestureGuard()
    expect(touch('touchstart', 2).defaultPrevented).toBe(true)
    expect(touch('touchmove', 3).defaultPrevented).toBe(true)
  })

  it('keeps single-finger tap and scroll untouched', () => {
    release = installTouchGestureGuard()
    expect(touch('touchstart', 1).defaultPrevented).toBe(false)
    expect(touch('touchmove', 1).defaultPrevented).toBe(false)
  })

  it('stops guarding after release', () => {
    installTouchGestureGuard()()
    expect(touch('touchstart', 2).defaultPrevented).toBe(false)
  })
})
