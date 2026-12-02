/**
 * Decide whether Reka UI's body scroll lock should compensate scrollbar width with paddingRight.
 *
 * When `scrollbar-gutter: stable` is supported (declared on `html[data-ui-theme='pearl']`),
 * the viewport already reserves the scrollbar track even while `body { overflow: hidden }` is active.
 * Letting Reka also inject `body.style.paddingRight = scrollbarWidth` double-reserves the gutter
 * and causes the entire background page to shrink inward when any dialog opens.
 */
export function resolveRekaScrollBody(): boolean {
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    if (CSS.supports('scrollbar-gutter', 'stable')) {
      return false
    }
  }
  return true
}
