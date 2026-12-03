// 触屏上的多指手势会和桌面环境抢输入：GNOME 用三指手势切换工作区时会中途夺走触摸序列，
// WebKit 的缩放手势收不到结束事件，状态卡住之后整个页面不再响应点击。
// 应用本身不需要多指手势（封面缩放走按钮、滚轮和单指拖动），因此这里在捕获阶段取消
// 所有「两根及以上手指」的触摸默认行为：捏合缩放与多指平移都不会再启动。
// 单指点击、拖动与滚动不受影响；鼠标和触控板由 zoomGuard 处理 wheel 与 gesture*。
const MULTI_TOUCH_THRESHOLD = 2

function blockMultiTouch(event: TouchEvent): void {
  if (event.touches.length >= MULTI_TOUCH_THRESHOLD) event.preventDefault()
}

export function installTouchGestureGuard(target: Window = window): () => void {
  // passive: false 才能 preventDefault；capture 保证先于页面自身的触摸处理
  const options: AddEventListenerOptions = { passive: false, capture: true }
  target.addEventListener('touchstart', blockMultiTouch, options)
  target.addEventListener('touchmove', blockMultiTouch, options)
  return () => {
    target.removeEventListener('touchstart', blockMultiTouch, options)
    target.removeEventListener('touchmove', blockMultiTouch, options)
  }
}
