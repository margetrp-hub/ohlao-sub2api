/**
 * /custom/:id — 1:1 mirror of Vue PearlApplicationView.vue + CustomPageView.vue.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useParams } from 'react-router'
import { ExternalLink, Link2 } from 'lucide-react'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { Markdown } from '@/components/Markdown'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { useAppStore } from '@/stores/app'
import { sanitizeUrl } from '@/lib/url'

function CustomAppContent() {
  const { id } = useParams<{ id: string }>()
  const { t } = useLocale()
  const publicSettings = useAppStore((s) => s.publicSettings)
  const frameRef = useRef<HTMLIFrameElement | null>(null)

  const menuItem = useMemo(
    () => (publicSettings?.custom_menu_items ?? []).find((item) => item.id === id),
    [id, publicSettings?.custom_menu_items],
  )

  const isMarkdown = Boolean(menuItem?.url?.startsWith('md:'))
  const markdownSource = isMarkdown ? (menuItem?.url || '').slice(3) : ''

  const embeddedUrl = useMemo(() => {
    if (!menuItem || isMarkdown) return ''
    return sanitizeUrl(menuItem.url, { allowRelative: true })
  }, [isMarkdown, menuItem])

  const syncTheme = useCallback(() => {
    const win = frameRef.current?.contentWindow
    if (!win || !embeddedUrl) return
    try {
      const targetOrigin = new URL(embeddedUrl, window.location.origin).origin
      const doc = document.documentElement
      const scheme = doc.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
      win.postMessage(
        {
          type: 'ohlao:theme-sync',
          theme: scheme,
          scheme,
          palette: doc.getAttribute('data-palette') || 'vermilion',
          design: doc.getAttribute('data-ui-design') || 'astryx',
          pack: doc.getAttribute('data-ui-pack') || '',
        },
        targetOrigin,
      )
    } catch {
      // ignore cross-origin URL parse issues
    }
  }, [embeddedUrl])

  useEffect(() => {
    const obs = new MutationObserver(syncTheme)
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-palette', 'data-ui-design', 'data-ui-pack'],
    })
    return () => obs.disconnect()
  }, [syncTheme])

  return (
    <PearlAccountPage title={menuItem?.label || t('customPage.title')}>
      {!menuItem ? (
        <div className="pearl-account-surface pearl-empty-cta" style={{ minHeight: 320 }}>
          <Link2 size={24} style={{ color: 'var(--muted)' }} />
          <h3>{t('customPage.notFoundTitle')}</h3>
          <p style={{ fontSize: 'var(--fs-body)', color: 'var(--muted)' }}>{t('customPage.notFoundDesc')}</p>
        </div>
      ) : isMarkdown ? (
        <div className="pearl-account-surface b3-pad">
          <Markdown source={markdownSource} />
        </div>
      ) : !embeddedUrl ? (
        <div className="pearl-account-surface pearl-empty-cta" style={{ minHeight: 320 }}>
          <h3>{t('customPage.notConfiguredTitle')}</h3>
          <p style={{ fontSize: 'var(--fs-body)', color: 'var(--muted)' }}>{t('customPage.notConfiguredDesc')}</p>
        </div>
      ) : (
        <div className="custom-embed-shell">
          {!menuItem.hide_open_button && (
            <a
              href={embeddedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm custom-open-fab"
            >
              <ExternalLink size={14} />
              {t('customPage.openInNewTab')}
            </a>
          )}
          <iframe
            ref={frameRef}
            src={embeddedUrl}
            title={menuItem.label}
            sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer"
            allowFullScreen
            onLoad={syncTheme}
          />
        </div>
      )}
    </PearlAccountPage>
  )
}

export function CustomAppPage() {
  return (
    <PearlWorkspaceShell>
      <CustomAppContent />
    </PearlWorkspaceShell>
  )
}
