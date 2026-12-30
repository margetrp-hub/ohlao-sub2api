// Split trailing multi-argument `:is(...)` and `:where(...)` compound selectors
// into comma-separated selectors so Chromium Blink hashes each branch into its
// O(1) class/tag/id RuleSet bucket instead of scanning every element in the
// universal `*` bucket on every style recalculation.
//
// Specificity invariants:
// - `:where(a, b)` -> `:where(a), :where(b)` (always preserves 0,0,0 specificity)
// - `:is(a, b)`    -> `a, b` ONLY when every branch has identical specificity
//                     (otherwise kept untouched so cascade order never shifts)

function splitTopLevel(str) {
  let depth = 0
  let cur = ''
  const parts = []
  for (let i = 0; i < str.length; i++) {
    const ch = str[i]
    if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth--
    else if (ch === ',' && depth === 0) {
      if (cur.trim()) parts.push(cur.trim())
      cur = ''
      continue
    }
    cur += ch
  }
  if (cur.trim()) parts.push(cur.trim())
  return parts
}

function estimateSpecificity(selector) {
  // Strip :where(...) (0 specificity) and quoted strings
  const cleaned = selector
    .replace(/"[^"]*"|'[^']*'/g, '')
    .replace(/:where\([^()]*\)/g, '')
  const ids = (cleaned.match(/#[\w-]+/g) || []).length
  const attrsAndClasses =
    (cleaned.match(/\.[\w-]+/g) || []).length +
    (cleaned.match(/\[[^\]]+\]/g) || []).length +
    (cleaned.match(/(?<!:):(?!(?:before|after|first-line|first-letter|placeholder|selection|backdrop|marker|is|where|not|has)\b)[\w-]+/g) || []).length
  const tags = (cleaned.replace(/#[\w-]+|\.[\w-]+|\[[^\]]+\]|::?[\w-]+(?:\([^()]*\))?/g, ' ').match(/\b[a-zA-Z][\w-]*/g) || []).length
  return `${ids},${attrsAndClasses},${tags}`
}

function findTrailingPseudoList(sel) {
  let depth = 0
  let lastComb = -1
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i]
    if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth--
    else if (depth === 0 && (ch === ' ' || ch === '>' || ch === '+' || ch === '~')) {
      lastComb = i
    }
  }
  const prefix = sel.slice(0, lastComb + 1)
  const compound = sel.slice(lastComb + 1)
  const fnMatch = compound.match(/^:(is|where)\(/)
  if (!fnMatch) return null
  const fnName = fnMatch[1]
  const openIdx = fnName.length + 1
  let d = 0
  let closeIdx = -1
  for (let i = openIdx; i < compound.length; i++) {
    if (compound[i] === '(') d++
    else if (compound[i] === ')') {
      d--
      if (d === 0) {
        closeIdx = i
        break
      }
    }
  }
  if (closeIdx === -1) return null
  const inner = compound.slice(openIdx + 1, closeIdx)
  const suffix = compound.slice(closeIdx + 1)
  const parts = splitTopLevel(inner)
  if (parts.length <= 1) return null
  // Bail out on complex combinator arguments inside `:is(...)` when suffix exists
  // or nested `:is`/`:has` inside `:is` where specificity calculation could differ.
  if (fnName === 'is') {
    if (parts.some(p => /:(?:is|not|has)\(/.test(p))) return null
    const specs = new Set(parts.map(estimateSpecificity))
    if (specs.size > 1) return null
  }
  return { prefix, fnName, parts, suffix }
}

module.exports = () => ({
  postcssPlugin: 'ohlao-pearl-flatten-selector-buckets',
  OnceExit(root) {
    root.walkRules(rule => {
      if (rule.parent && rule.parent.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) {
        return
      }
      if (!rule.selector || (!rule.selector.includes(':is(') && !rule.selector.includes(':where('))) {
        return
      }
      const next = []
      let changed = false
      for (const rawSel of rule.selectors) {
        const hit = findTrailingPseudoList(rawSel.trim())
        if (hit && next.length + hit.parts.length <= 96) {
          for (const part of hit.parts) {
            const branch = hit.fnName === 'where' ? `:where(${part})` : part
            next.push(`${hit.prefix}${branch}${hit.suffix}`)
          }
          changed = true
        } else {
          next.push(rawSel)
        }
      }
      if (changed) {
        rule.selectors = next
      }
    })
  }
})
module.exports.postcss = true
