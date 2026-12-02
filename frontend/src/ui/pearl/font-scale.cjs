// Change font sizes without scaling rem-based layouts or the viewport.
module.exports = () => ({
  postcssPlugin: 'ohlao-pearl-font-scale',
  OnceExit(root) {
    root.walkDecls('font-size', declaration => {
      if (declaration.value.includes('--font-scale')) return
      if (declaration.parent.type === 'rule' && /(^|,)\s*(html|:root)\s*(,|$)/.test(declaration.parent.selector)) return
      declaration.value = declaration.value.replace(/(\d*\.?\d+)(px|rem|em)/g, 'calc($1$2 * var(--font-scale, 1))')
    })
  }
})
module.exports.postcss = true
