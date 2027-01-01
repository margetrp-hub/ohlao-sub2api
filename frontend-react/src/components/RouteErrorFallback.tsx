import { isRouteErrorResponse, useRouteError } from 'react-router'
import { AlertTriangle, Home, RotateCw } from 'lucide-react'
import { CopyActionButton } from '@/components/CopyActionButton'
import { useLocale } from '@/app/useLocale'

function describeError(error: unknown): { headline: string; detail: string; diagnostics: string } {
  if (isRouteErrorResponse(error)) {
    const detail =
      typeof error.data === 'string' && error.data.trim()
        ? error.data.trim()
        : error.statusText || `HTTP ${error.status}`
    return {
      headline: `${error.status} ${error.statusText || ''}`.trim(),
      detail,
      diagnostics: JSON.stringify(
        {
          type: 'RouteErrorResponse',
          status: error.status,
          statusText: error.statusText,
          path: typeof window !== 'undefined' ? window.location.pathname + window.location.search : '',
          time: new Date().toISOString(),
        },
        null,
        2,
      ),
    }
  }

  if (error instanceof Error) {
    return {
      headline: error.name || 'Error',
      detail: error.message || 'Unexpected application error',
      diagnostics: JSON.stringify(
        {
          name: error.name,
          message: error.message,
          path: typeof window !== 'undefined' ? window.location.pathname + window.location.search : '',
          time: new Date().toISOString(),
        },
        null,
        2,
      ),
    }
  }

  const fallbackText = typeof error === 'string' ? error : 'Unexpected error'
  return {
    headline: 'Unexpected Error',
    detail: fallbackText,
    diagnostics: JSON.stringify(
      {
        message: fallbackText,
        path: typeof window !== 'undefined' ? window.location.pathname + window.location.search : '',
        time: new Date().toISOString(),
      },
      null,
      2,
    ),
  }
}

export function RouteErrorFallback() {
  const error = useRouteError()
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const info = describeError(error)

  const isChunkError =
    /dynamically imported module|importing a module script failed|chunkloaderror|loading chunk/i.test(
      info.detail,
    )

  return (
    <div
      role="alert"
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: '24px 16px',
        background: 'var(--canvas, var(--ui-bg))',
        color: 'var(--text, var(--ui-text))',
      }}
    >
      <section
        className="pearl-route-error-card"
        style={{
          width: '100%',
          maxWidth: 520,
          minWidth: 0,
          padding: '24px 22px',
          borderRadius: 'var(--radius-panel, 16px)',
          border: '1px solid var(--border, var(--ui-border))',
          background: 'var(--surface, var(--ui-surface))',
          boxShadow: 'var(--panel-shadow)',
          display: 'grid',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span
            aria-hidden="true"
            style={{
              width: 38,
              height: 38,
              flex: 'none',
              borderRadius: 10,
              display: 'grid',
              placeItems: 'center',
              background: 'color-mix(in srgb, var(--danger, var(--ui-danger)) 12%, transparent)',
              color: 'var(--danger, var(--ui-danger))',
            }}
          >
            <AlertTriangle size={19} />
          </span>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 600, lineHeight: 1.3 }}>
              {isChunkError
                ? isZh
                  ? '页面资源已更新，请刷新加载最新版本'
                  : 'App resources updated — reload to continue'
                : isZh
                  ? '页面渲染遇到异常'
                  : 'Something went wrong on this page'}
            </h1>
            <p
              style={{
                margin: '4px 0 0',
                fontSize: 12.5,
                color: 'var(--muted, var(--ui-text-muted))',
                overflowWrap: 'anywhere',
              }}
            >
              {isChunkError
                ? isZh
                  ? '检测到站点刚发布新版本，或当前网络暂时中断。'
                  : 'A newer build may have been deployed, or the connection dropped.'
                : isZh
                  ? '你的账号和已保存草稿不受影响，刷新或返回首页即可继续使用。'
                  : 'Your account and saved drafts are safe. Reload or return home to continue.'}
            </p>
          </div>
        </div>

        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid var(--border, var(--ui-border))',
            background: 'var(--surface-soft, var(--ui-surface-muted))',
            fontFamily: 'var(--font-mono, monospace)',
            fontSize: 12,
            lineHeight: 1.5,
            color: 'var(--muted, var(--ui-text-muted))',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
            maxHeight: 132,
            overflowY: 'auto',
          }}
        >
          <strong style={{ color: 'var(--text, var(--ui-text))' }}>{info.headline}: </strong>
          {info.detail}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => window.location.reload()}
          >
            <RotateCw size={14} aria-hidden="true" />
            <span>{isZh ? '刷新页面' : 'Reload page'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => window.location.assign('/dashboard')}
          >
            <Home size={14} aria-hidden="true" />
            <span>{isZh ? '返回控制台' : 'Back to dashboard'}</span>
          </button>
          <CopyActionButton
            text={info.diagnostics}
            className="btn btn-secondary btn-sm"
            label={isZh ? '复制诊断信息' : 'Copy diagnostics'}
            copiedLabel={isZh ? '已复制诊断' : 'Copied'}
            toastMessage={isZh ? '已复制错误诊断信息' : 'Copied error diagnostics'}
          />
        </div>
      </section>
    </div>
  )
}
