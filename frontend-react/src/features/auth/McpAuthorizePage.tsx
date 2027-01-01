/**
 * /oauth/mcp/authorize — 1:1 mirror of Vue MCPOAuthAuthorizeView.vue.
 */
import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { Plug } from 'lucide-react'
import { UiLocaleSwitcher, type LocaleOption, type UiLocale } from '@ai-design-system/react/primitives'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { PearlAppearance } from '@/components/PearlAppearance'
import { PearlSelect } from '@/components/PearlSelect'
import { mcpDomain, type MCPAccessScope, type MCPAuthorization, type MCPConsent } from '@/api/domains/mcp'
import { setLocale } from '@/i18n'
import { sanitizeOAuthRedirectUrl, sanitizeUrl } from '@/lib/url'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const LOCALE_OPTIONS: ReadonlyArray<LocaleOption> = [
  { code: 'zh-CN', label: 'Chinese', nativeLabel: '中', shortLabel: '中', dir: 'ltr' },
  { code: 'en-US', label: 'English', nativeLabel: 'EN', shortLabel: 'EN', dir: 'ltr' },
]

export function McpAuthorizePage() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const uiLocale: UiLocale = isZh ? 'zh-CN' : 'en-US'
  const [searchParams] = useSearchParams()
  const siteName = useAppStore((s) => s.siteName)
  const siteLogo = useAppStore((s) => s.siteLogo)
  const user = useAuthStore((s) => s.user)
  const isAdmin = useAuthStore((s) => s.isAdmin)

  const [logoFailed, setLogoFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [consent, setConsent] = useState<MCPConsent | null>(null)
  const [authorization, setAuthorization] = useState<MCPAuthorization | null>(null)
  const [scope, setScope] = useState<MCPAccessScope>('user')
  const [readOnly, setReadOnly] = useState(true)

  const logoSrc = sanitizeUrl(siteLogo || '', { allowRelative: true, allowDataUrl: true })

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setPreviewError('')
      try {
        const req: MCPAuthorization = {
          response_type: searchParams.get('response_type') || '',
          client_id: searchParams.get('client_id') || '',
          redirect_uri: searchParams.get('redirect_uri') || '',
          code_challenge: searchParams.get('code_challenge') || '',
          code_challenge_method: searchParams.get('code_challenge_method') || '',
          resource: searchParams.get('resource') || '',
          scope: searchParams.get('scope') || undefined,
          state: searchParams.get('state') || undefined,
        }
        if (
          req.response_type !== 'code' ||
          !req.client_id ||
          !req.redirect_uri ||
          req.code_challenge_method !== 'S256' ||
          !req.code_challenge ||
          !req.resource
        ) {
          throw new Error(t('mcp.invalidRequest'))
        }
        const preview = await mcpDomain.previewAuthorization(req)
        if (!active) return
        setAuthorization(req)
        setConsent(preview)
      } catch (err) {
        if (!active) return
        setPreviewError(
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : t('mcp.consentLoadFailed'),
        )
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [searchParams, t])

  async function decide(approved: boolean, e?: FormEvent) {
    e?.preventDefault()
    if (!authorization || !consent || submitting) return
    setSubmitting(true)
    setSubmitError('')
    try {
      const res = await mcpDomain.authorize({
        authorization,
        approved,
        scope: approved && isAdmin ? scope : 'user',
        read_only: approved ? readOnly : true,
      })
      const safeRedirect = sanitizeOAuthRedirectUrl(res.redirect_url)
      if (!safeRedirect) {
        setSubmitError(isZh ? '回调地址协议不合法，已拒绝跳转' : 'Blocked unsafe redirect URL')
        return
      }
      window.location.assign(safeRedirect)
    } catch (err) {
      setSubmitError(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('common.error'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="pearl-ui pearl-mcp-auth-page">
      <header className="pearl-mcp-auth-header">
        <PlaneLink to="/" className="pearl-mcp-auth-brand" title={siteName}>
          {logoSrc && !logoFailed ? (
            <img src={logoSrc} alt="" width={26} height={26} onError={() => setLogoFailed(true)} />
          ) : (
            <span className="pearl-mcp-auth-brand-mark" aria-hidden="true">
              {(siteName || 'A').slice(0, 1).toUpperCase()}
            </span>
          )}
          <span>{siteName}</span>
        </PlaneLink>
        <div className="pearl-auth-preferences">
          <PearlAppearance compact />
          <UiLocaleSwitcher
            value={uiLocale}
            locales={LOCALE_OPTIONS}
            variant="segmented"
            onValueChange={(next) => setLocale(next === 'zh-CN' ? 'zh' : 'en')}
          />
        </div>
      </header>
      <main className="pearl-mcp-auth-main">
      <section
        className="pearl-account-surface b3-pad b3-stack"
        style={{ maxWidth: 640, margin: '0 auto' }}
      >
        <div className="b3-row" style={{ alignItems: 'flex-start' }}>
          <div style={{ padding: 10, borderRadius: 12, background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Plug size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 'var(--fs-xl)' }}>{t('mcp.consentTitle')}</h1>
            <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-body)', color: 'var(--muted)' }}>
              {t('mcp.consentDescription')}
            </p>
          </div>
        </div>

        {loading ? (
          <p style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }} role="status">
            {t('mcp.consentLoading')}
          </p>
        ) : previewError ? (
          <div className="b3-stack">
            <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--fs-body)' }}>
              {previewError}
            </p>
            <PlaneLink to="/settings/mcp" className="btn btn-secondary">
              {t('mcp.backToConnections')}
            </PlaneLink>
          </div>
        ) : consent ? (
          <form onSubmit={(e) => void decide(true, e)} className="b3-stack">
            <div className="b3-soft-box b3-stack" style={{ gap: 10, fontSize: 'var(--fs-body)' }}>
              <div>
                <span style={{ color: 'var(--muted)' }}>{t('mcp.applicationName')}</span>
                <div data-testid="client-name" style={{ fontSize: 'var(--fs-subtitle)', fontWeight: 600 }}>
                  {consent.client_name}
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--muted)' }}>{t('mcp.returnAddress')}</span>
                <div data-testid="redirect-uri" className="font-mono" style={{ fontSize: 'var(--fs-sm)', wordBreak: 'break-all' }}>
                  {consent.redirect_uri}
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--muted)' }}>{t('mcp.requestedAccess')}</span>
                <div className="font-mono" style={{ fontSize: 'var(--fs-sm)', wordBreak: 'break-all' }}>
                  {consent.resource}
                </div>
              </div>
            </div>

            {user?.email && (
              <p style={{ margin: 0, fontSize: 'var(--fs-body)' }}>{t('mcp.signedInAs', { email: user.email })}</p>
            )}

            <div className="b3-field">
              <label htmlFor="mcp-auth-scope">{t('mcp.scope')}</label>
              <PearlSelect
                id="mcp-auth-scope"
                value={scope}
                ariaLabel={t('mcp.scope')}
                disabled={submitting}
                style={{ width: '100%' }}
                options={[
                  { value: 'user', label: t('mcp.userScope') },
                  ...(isAdmin ? [{ value: 'admin', label: t('mcp.adminScope') }] : []),
                ]}
                onChange={(val) => setScope(val === 'admin' ? 'admin' : 'user')}
              />
            </div>

            <div className="b3-field">
              <label htmlFor="mcp-auth-permissions">{t('mcp.permissions')}</label>
              <PearlSelect
                id="mcp-auth-permissions"
                value={String(readOnly)}
                ariaLabel={t('mcp.permissions')}
                disabled={submitting}
                style={{ width: '100%' }}
                options={[
                  { value: 'true', label: t('mcp.readOnly') },
                  { value: 'false', label: t('mcp.readWrite') },
                ]}
                onChange={(val) => setReadOnly(val === 'true')}
              />
            </div>

            {submitError && (
              <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--fs-body)' }}>
                {submitError}
              </p>
            )}

            <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                data-testid="deny"
                disabled={submitting}
                onClick={() => void decide(false)}
              >
                {t('mcp.deny')}
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                data-testid="approve"
                disabled={submitting}
              >
                {submitting ? t('common.processing') : t('mcp.approve')}
              </button>
            </div>
          </form>
        ) : null}
      </section>
      </main>
    </div>
  )
}
