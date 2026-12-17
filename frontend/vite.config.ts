import { defineConfig, loadEnv, Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import checker from 'vite-plugin-checker'
import { resolve } from 'path'

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character)
}

function isSafeImageUrl(value: string): boolean {
  const trimmed = value.trim()
  if ((trimmed.startsWith('/') && !trimmed.startsWith('//')) || /^data:image\//i.test(trimmed)) {
    return true
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function injectBranding(html: string, config: { site_name?: string; site_logo?: string }): string {
  let brandedHtml = html
  const siteName = config.site_name?.trim()
  if (siteName) {
    brandedHtml = brandedHtml.replace(
      /<title>[^<]*<\/title>/i,
      `<title>${escapeHtml(siteName)} - AI API Gateway</title>`,
    )
  }

  const siteLogo = config.site_logo?.trim()
  if (siteLogo && isSafeImageUrl(siteLogo)) {
    brandedHtml = brandedHtml.replace(
      /<link\s+rel=["']icon["'][^>]*>/i,
      `<link rel="icon" href="${escapeHtml(siteLogo)}" />`,
    )
  }
  return brandedHtml
}

/**
 * Vite 插件：开发模式下注入公开配置到 index.html
 * 与生产模式的后端注入行为保持一致，消除闪烁
 */
function injectPublicSettings(backendUrl: string): Plugin {
  return {
    name: 'inject-public-settings',
    apply: 'serve',
    transformIndexHtml: {
      order: 'pre',
      async handler(html) {
        try {
          const response = await fetch(`${backendUrl}/api/v1/settings/public`, {
            signal: AbortSignal.timeout(2000)
          })
          if (response.ok) {
            const data = await response.json()
            if (data.code === 0 && data.data) {
              const script = `<script>window.__APP_CONFIG__=${JSON.stringify(data.data)};</script>`
              return injectBranding(html, data.data).replace('</head>', `${script}\n</head>`)
            }
          }
        } catch (e) {
          console.warn('[vite] 无法获取公开配置，将回退到 API 调用:', (e as Error).message)
        }
        return html
      }
    }
  }
}

// The public homepage has its own entry. Auth pages can still discover their
// exact route, locale and CSS from the HTML instead of waiting for three imports.
function preloadAuthEntry(): Plugin {
  return {
    name: 'preload-auth-entry',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        const chunks = Object.values(bundle!).filter(asset => asset.type === 'chunk')
        const collect = (suffix: string) => {
          const entry = chunks.find(chunk => Object.keys(chunk.modules).some(id => id.replace(/\\/g, '/').endsWith(suffix)))!
          const files = new Set<string>()
          const visit = (name: string) => {
            if (files.has(name)) return
            files.add(name)
            const chunk = bundle![name]
            if (chunk.type === 'chunk') {
              chunk.imports.forEach(visit)
              const css = (chunk as typeof chunk & { viteMetadata: { importedCss: Set<string> } }).viteMetadata.importedCss
              css.forEach(file => files.add(file))
            }
          }
          visit(entry.fileName)
          return Array.from(files).map(file => '/'+file)
        }
        const authRoutes = Object.fromEntries(['Login', 'Register', 'ForgotPassword', 'ResetPassword'].map(name => [
          '/'+name.replace(/[A-Z]/g, (letter, index) => (index ? '-' : '')+letter.toLowerCase()),
          [...collect('/src/ui/pearl/components/header/PearlAuthLayout.vue'), ...collect('/src/views/auth/'+name+'View.vue')]
        ]))
        const publicRoutes: Record<string, string[]> = {
          '/docs': collect('/src/ui/public/PublicDocs.vue'),
          '/catalog': collect('/src/views/ModelPlazaView.vue'),
          '/model-plaza': collect('/src/views/ModelPlazaView.vue'),
          '/image': collect('/src/ui/public/PublicImagePage.vue'),
          '/video': collect('/src/ui/public/PublicVideoPage.vue'),
          '/monitor': collect('/src/views/user/ChannelStatusView.vue'),
          '/key-usage': collect('/src/views/KeyUsageView.vue'),
        }
        const routes = { ...authRoutes, ...publicRoutes }
        const assets = {
          main: collect('/src/main.ts'),
          workspace: collect('/src/components/layout/PearlWorkspaceShell.vue'),
          routes,
          en: collect('/src/i18n/locales/en/common.ts'),
          zh: collect('/src/i18n/locales/zh/common.ts')
        }
        return html.replace('</head>', `<script nonce="__CSP_NONCE_VALUE__">
{const assets=${JSON.stringify(assets)};const path=location.pathname.replace(/\\/+$/,'')||'/';const route=assets.routes[path];
const list=route?(()=>{const saved=localStorage.getItem('sub2api_locale');const locale=saved==='zh'||saved==='en'?saved:navigator.language.toLowerCase().startsWith('zh')?'zh':'en';return [...assets.main,...route,...assets[locale]]})():[...assets.main,...assets.workspace];
for(const href of new Set(list)){const link=document.createElement('link');link.href=href;link.rel=href.endsWith('.css')?'stylesheet':'modulepreload';link.crossOrigin='';document.head.append(link)}}
</script></head>`)
      }
    }
  }
}

export default defineConfig(({ mode }) => {
  // 加载环境变量
  const env = loadEnv(mode, process.cwd(), '')
  const backendUrl = env.VITE_DEV_PROXY_TARGET || 'http://localhost:8080'
  const devPort = Number(env.VITE_DEV_PORT || 3000)

  return {
    plugins: [
      vue(),
      checker({
        vueTsc: true
      }),
      injectPublicSettings(backendUrl),
      preloadAuthEntry()
    ],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      // 使用 vue-i18n 运行时版本，避免 CSP unsafe-eval 问题
      'vue-i18n': 'vue-i18n/dist/vue-i18n.runtime.esm-bundler.js'
    }
  },
  define: {
    // 启用 vue-i18n JIT 编译，在 CSP 环境下处理消息插值
    // JIT 编译器生成 AST 对象而非 JS 代码，无需 unsafe-eval
    __INTLIFY_JIT_COMPILATION__: true
  },
  build: {
    outDir: '../backend/internal/web/dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        /**
         * 手动分包配置
         * 分离第三方库并按功能合并应用代码，避免循环依赖
         */
        manualChunks(id: string) {
          if (id.includes('node_modules')) {
            // Keep the optional companion renderer out of the initial vendor payload.
            if (id.includes('/three/')) return 'vendor-three'
            // Match package boundaries: /vue/ also matches @floating-ui/vue and
            // @lucide/vue, pulling UI dependencies back into the runtime chunk.
            if (
              id.includes('/node_modules/vue/') ||
              id.includes('/node_modules/vue-router/') ||
              id.includes('/node_modules/pinia/') ||
              id.includes('/node_modules/@vue/')
            ) {
              return 'vendor-vue'
            }

            // UI 工具库（较大，单独分离）
            if (id.includes('/xlsx/')) return 'vendor-spreadsheet'
            if (id.includes('/@vueuse/')) {
              return 'vendor-ui'
            }

            // 图表库
            if (id.includes('/chart.js/') || id.includes('/vue-chartjs/')) {
              return 'vendor-chart'
            }

            // 国际化
            if (id.includes('/vue-i18n/') || id.includes('/@intlify/')) {
              return 'vendor-i18n'
            }

            // OHLAO_AIRWALLEX_LAZY_CHUNK
            // Payment SDKs stay isolated so login and dashboard routes never execute them.
            if (id.includes('/@airwallex/components-sdk/')) {
              return 'vendor-airwallex'
            }

            // Stripe 仅在支付流程中按需加载，避免进入首页公共依赖。
            if (id.includes('/@stripe/stripe-js/')) {
              return 'vendor-stripe'
            }

            // Let Rollup keep remaining dependencies with their real consumers.
            // A catch-all chunk makes auth download optional admin libraries.
          }

          // 应用代码：按入口点自动分包，不手动干预
          // 这样可以避免循环依赖，同时保持合理的 chunk 数量
        }
      }
    }
  },
    server: {
      host: '0.0.0.0',
      port: devPort,
      proxy: {
        '/game': {
          // The native server owns the game's independent HTML entries and assets.
          target: env.VITE_DEV_GAME_TARGET || backendUrl,
          changeOrigin: true
        },
        '/api': {
          target: backendUrl,
          changeOrigin: true
        },
        '/v1': {
          target: backendUrl,
          changeOrigin: true
        },
        '/setup': {
          target: backendUrl,
          changeOrigin: true
        }
      }
    }
  }
})
