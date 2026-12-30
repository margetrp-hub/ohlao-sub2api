import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

type PostCssAtRuleLike = {
  type?: string
  name?: string
  params?: string
  parent?: PostCssNodeLike
}
type PostCssRuleLike = {
  type?: string
  selectors?: string[]
  selector?: string
  parent?: PostCssNodeLike
}
type PostCssNodeLike = PostCssAtRuleLike | PostCssRuleLike
type PostCssRootLike = {
  source?: { input?: { file?: string } }
  walkRules: (cb: (rule: PostCssRuleLike) => void) => void
  walkAtRules: (cb: (atRule: PostCssAtRuleLike) => void) => void
}

function isInsideNonScopeableAtRule(node: PostCssNodeLike | undefined): boolean {
  let cur = node?.parent
  while (cur) {
    if (
      cur.type === 'atrule' &&
      'name' in cur &&
      typeof cur.name === 'string' &&
      /^(?:(?:-webkit-|-moz-)?keyframes|font-face|property|page|counter-style|font-palette-values)$/i.test(cur.name)
    ) {
      return true
    }
    cur = cur.parent
  }
  return false
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function scopeSelector(raw: string, scope: string): string {
  const sel = raw.trim()
  if (!sel || sel.startsWith(scope)) return sel
  if (/^(?::root|html|body|#bunker-app|#studio-root)(?![\w-])/i.test(sel)) {
    let next = sel.replace(/^(?::root|html|body|#bunker-app|#studio-root)(?![\w-])/i, scope)
    const collapseRe = new RegExp(
      `^(${escapeRegExp(scope)}(?:\\[[^\\]]*\\]|\\.[\\w-]+)*)\\s+(?:html|body|#bunker-app|#studio-root)(?![\\w-])`,
      'i',
    )
    next = next.replace(collapseRe, '$1')
    return next
  }
  if (/^\[(?:data-studio-embedded|data-theme|data-ias-theme|data-palette|data-ui-|lang)/i.test(sel)) {
    return `${scope}${sel}`
  }
  return `${scope} ${sel}`
}

function createScopeEmbeddedAppsPostCssPlugin() {
  return {
    postcssPlugin: 'ohlao-scope-embedded-apps',
    Root(root: PostCssRootLike) {
      const file = (root.source?.input?.file || '').replace(/\\/g, '/')
      let scope = ''
      let prefixLayers = ''
      if (file.includes('/apps/studio/src/')) {
        scope = '.ohlao-studio-host'
        prefixLayers = 'studio-'
      } else if (file.includes('/apps/haolema/src/bunker/')) {
        scope = '.ohlao-bunker-root'
      }
      if (!scope) return

      if (prefixLayers) {
        root.walkAtRules((atRule) => {
          if (atRule.name?.toLowerCase() === 'layer' && atRule.params) {
            atRule.params = atRule.params
              .split(',')
              .map((part) => {
                const name = part.trim()
                if (!name || name.startsWith(prefixLayers)) return name
                return `${prefixLayers}${name}`
              })
              .join(', ')
          }
        })
      }

      root.walkRules((rule) => {
        if (isInsideNonScopeableAtRule(rule)) return
        const list = Array.isArray(rule.selectors) && rule.selectors.length > 0
          ? rule.selectors
          : rule.selector
            ? [rule.selector]
            : []
        if (list.length === 0) return
        const next: string[] = []
        const seen = new Set<string>()
        for (const item of list) {
          const scoped = scopeSelector(item, scope)
          if (scoped && !seen.has(scoped)) {
            seen.add(scoped)
            next.push(scoped)
          }
        }
        rule.selectors = next
      })
    },
  }
}

function createPearlFontScalePostCssPlugin() {
  return {
    postcssPlugin: 'ohlao-pearl-font-scale',
    OnceExit(root: PostCssRootLike & { walkDecls?: (prop: string, cb: (decl: { value: string; parent?: PostCssNodeLike }) => void) => void }) {
      const file = (root.source?.input?.file || '').replace(/\\/g, '/')
      // Keep the approved Song-dynasty handscroll landing page & standalone public header pixel-exact
      if (file.endsWith('/styles/home.css') || file.endsWith('/styles/gateway-header.css')) return
      root.walkDecls?.('font-size', (decl) => {
        if (decl.value.includes('--font-scale')) return
        const parent = decl.parent
        if (isInsideNonScopeableAtRule(parent)) return
        if (
          parent &&
          parent.type === 'rule' &&
          'selector' in parent &&
          typeof parent.selector === 'string' &&
          /(^|,)\s*(html|:root)\s*(,|$)/.test(parent.selector)
        ) {
          return
        }
        decl.value = decl.value.replace(
          /(\d*\.?\d+)(px|rem|em)/g,
          'calc($1$2 * var(--font-scale, 1))',
        )
      })
    },
  }
}

// Dual-plane asset isolation (plan §5.1):
// Production builds emit assets under /react/assets/* so Go FrontendServer can
// serve React 19 and Vue 3 side-by-side without asset collisions.
// Use `pnpm run build:embed` to emit directly into ../backend/internal/web/dist/react.
export default defineConfig(({ command, mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  const backendUrl = env.VITE_DEV_PROXY_TARGET || 'http://localhost:8080'
  let backendOrigin = ''
  try {
    backendOrigin = new URL(backendUrl).origin
  } catch {
    backendOrigin = ''
  }

  return {
    base: command === 'build' ? '/react/' : '/',
    publicDir: command === 'serve' ? '../frontend/public' : false,
    define: command === 'serve' && backendOrigin
      ? { 'import.meta.env.VITE_DEV_EMBED_ORIGIN': JSON.stringify(backendOrigin) }
      : { 'import.meta.env.VITE_DEV_EMBED_ORIGIN': JSON.stringify('') },
    plugins: [react()],
    css: {
      postcss: {
        plugins: [createScopeEmbeddedAppsPostCssPlugin(), createPearlFontScalePostCssPlugin()],
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom', 'lucide-react'],
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '@embedded-studio': fileURLToPath(new URL('../apps/studio/src', import.meta.url)),
        '@embedded-haolema': fileURLToPath(new URL('../apps/haolema/src', import.meta.url)),
      },
    },
    server: {
      port: Number(env.VITE_DEV_PORT || 5174),
      fs: {
        allow: ['.', '../docs/legal', '../apps/studio/src', '../apps/haolema/src'],
      },
      proxy: {
        '/api/v1/game': {
          target: backendUrl,
          changeOrigin: true,
          configure: (proxy) => {
            if (!backendOrigin) return
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.setHeader('origin', backendOrigin)
              proxyReq.setHeader('referer', `${backendOrigin}/activities/game`)
            })
          },
        },
        '/api': { target: backendUrl, changeOrigin: true },
        '/v1': { target: backendUrl, changeOrigin: true },
        '/media': { target: backendUrl, changeOrigin: true },
        '/ohlao-home-assets': { target: backendUrl, changeOrigin: true },
        '/game/': { target: backendUrl, changeOrigin: true },
        '/studio/': { target: backendUrl, changeOrigin: true },
        '/studio-api': {
          target: backendUrl,
          changeOrigin: true,
          configure: (proxy) => {
            if (!backendOrigin) return
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.setHeader('origin', backendOrigin)
              proxyReq.setHeader('referer', `${backendOrigin}/studio/`)
            })
          },
        },
      },
    },
    preview: { port: 4174 },
    build: {
      outDir: 'dist',
      sourcemap: false,
      chunkSizeWarningLimit: 900,
    },
  }
})
