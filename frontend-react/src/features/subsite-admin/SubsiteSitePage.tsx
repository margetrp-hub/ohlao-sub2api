import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useSearchParams } from 'react-router'
import {
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Mail,
  Monitor,
  Moon,
  Plus,
  Send,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react'
import { UiBadge, UiDialog, UiSegmentedControl, UiSelect, UiSwitch, useToast } from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'
import { useAuthStore } from '@/stores/auth'
import {
  subsiteAdminDomain,
  type SubsiteDomain,
} from '@/api/domains/subsiteAdmin'
import {
  isValidSubsiteLogoURL,
  readFileAsDataURL,
  validateSubsiteLogoFile,
} from '@/utils/subsiteLogo'
import {
  SubsiteWorkspaceShell,
  extractErrorText,
  useSubsiteWorkspace,
} from './SubsiteWorkspaceShell'

type SiteTab = 'brand' | 'domains' | 'smtp'

const PALETTE_PRESETS = [
  { id: '', labelZh: '跟随用户选择', labelEn: 'Follow User' },
  { id: 'vermilion', labelZh: '温润纸墨', labelEn: 'Paper Ink' },
  { id: 'ios', labelZh: '液态玻璃', labelEn: 'Liquid Glass' },
  { id: 'black-gold', labelZh: '黑金奢曜', labelEn: 'Frost Gold' },
  { id: 'neutral-black', labelZh: '极简工程', labelEn: 'Minimal Ink' },
]

function SubsiteSiteContent() {
  const { t, locale } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const userEmail = useAuthStore((s) => s.user?.email || '')
  const { overview, isReadOnly, loadOverview, domainStatusLabel, certStatusLabel } = useSubsiteWorkspace()
  const [searchParams, setSearchParams] = useSearchParams()

  const rawTab = searchParams.get('tab')
  const siteTab: SiteTab = rawTab === 'domains' || rawTab === 'smtp' ? rawTab : 'brand'
  const selectTab = (tab: SiteTab) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', tab)
    setSearchParams(next, { replace: true })
  }

  const [saving, setSaving] = useState(false)
  const [uploadingMedia, setUploadingMedia] = useState(false)
  const [smtpSaving, setSmtpSaving] = useState(false)
  const [smtpTesting, setSmtpTesting] = useState(false)
  const [smtpTestEmail, setSmtpTestEmail] = useState(userEmail)
  const [newDomain, setNewDomain] = useState('')
  const [busyDomainId, setBusyDomainId] = useState<number | null>(null)
  const [pendingDeleteDomain, setPendingDeleteDomain] = useState<SubsiteDomain | null>(null)
  const [diagnostics, setDiagnostics] = useState<
    Record<number, { ok: boolean; message: string; checkedAt: string }>
  >({})

  const logoInputRef = useRef<HTMLInputElement | null>(null)
  const loginMediaInputRef = useRef<HTMLInputElement | null>(null)

  const [brand, setBrand] = useState({
    site_name: '',
    site_subtitle: '',
    logo_url: '',
    contact_url: '',
    footer_text: '',
    home_theme: 'flagship' as 'flagship' | 'classic' | 'terminal' | 'editorial' | 'custom',
    home_custom_url: '',
    default_theme_palette: '',
    default_theme_mode: '' as '' | 'dark' | 'light',
    ticket_min_balance: 0,
    model_plaza_description: '',
    show_main_announcements: false,
    studio_enabled: false,
    game_enabled: false,
    login_media_url: '',
    login_media_type: '' as '' | 'image' | 'video',
    payment_mode: 'platform' as 'platform' | 'redeem_only',
    external_purchase_url: '',
  })

  const [smtp, setSmtp] = useState({
    enabled: false,
    host: '',
    port: 465,
    username: '',
    password: '',
    clear_password: false,
    from_email: '',
    from_name: '',
    use_tls: true,
  })

  const syncedIdRef = useRef<string>('')
  useEffect(() => {
    if (!overview) return
    const sig = `${overview.subsite.id}:${overview.subsite.updated_at}`
    if (syncedIdRef.current === sig) return
    syncedIdRef.current = sig
    const s = overview.subsite
    setBrand({
      site_name: s.site_name || '',
      site_subtitle: s.site_subtitle || '',
      logo_url: s.logo_url || '',
      contact_url: s.contact_url || '',
      footer_text: s.footer_text || '',
      home_theme:
        s.home_theme === 'classic' ||
        s.home_theme === 'terminal' ||
        s.home_theme === 'editorial' ||
        s.home_theme === 'custom'
          ? s.home_theme
          : 'flagship',
      home_custom_url: s.home_custom_url || '',
      default_theme_palette: s.default_theme_palette || '',
      default_theme_mode: s.default_theme_mode === 'dark' || s.default_theme_mode === 'light' ? s.default_theme_mode : '',
      ticket_min_balance: Math.max(0, Number(s.ticket_min_balance ?? 0) || 0),
      model_plaza_description: s.model_plaza_description || '',
      show_main_announcements: Boolean(s.show_main_announcements),
      studio_enabled: Boolean(s.studio_enabled),
      game_enabled: Boolean(s.game_enabled),
      login_media_url: s.login_media_url || '',
      login_media_type: s.login_media_type === 'image' || s.login_media_type === 'video' ? s.login_media_type : '',
      payment_mode: s.payment_mode === 'redeem_only' ? 'redeem_only' : 'platform',
      external_purchase_url: s.external_purchase_url || '',
    })
    setSmtp({
      enabled: Boolean(s.smtp_enabled),
      host: s.smtp_host || '',
      port: Number(s.smtp_port) > 0 ? Number(s.smtp_port) : 465,
      username: s.smtp_username || '',
      password: '',
      clear_password: false,
      from_email: s.smtp_from_email || '',
      from_name: s.smtp_from_name || '',
      use_tls: s.smtp_use_tls ?? true,
    })
    if (!smtpTestEmail && userEmail) setSmtpTestEmail(userEmail)
  }, [overview, smtpTestEmail, userEmail])

  const copyValue = useCallback(
    async (value?: string) => {
      if (!value) return
      try {
        await navigator.clipboard.writeText(value)
        toast.notify({ tone: 'success', title: t('subsite.common.copied') })
      } catch {
        toast.notify({ tone: 'warning', title: value })
      }
    },
    [t, toast],
  )

  const recordDiag = (domainId: number, ok: boolean, message: string) => {
    const now = new Date()
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
    setDiagnostics((prev) => ({ ...prev, [domainId]: { ok, message, checkedAt: ts } }))
  }

  const handleLogoFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const check = validateSubsiteLogoFile(file)
    if (!check.ok) {
      const msg =
        check.reason === 'svg_forbidden'
          ? t('subsite.workspace.brand.logoSvgForbidden')
          : check.reason === 'too_large'
            ? t('subsite.workspace.brand.logoTooLarge')
            : t('subsite.workspace.brand.logoUnsupportedType')
      toast.notify({ tone: 'danger', title: msg })
      e.target.value = ''
      return
    }
    try {
      const dataUrl = await readFileAsDataURL(file)
      if (!isValidSubsiteLogoURL(dataUrl)) {
        toast.notify({ tone: 'danger', title: t('subsite.workspace.brand.logoUnsupportedType') })
        return
      }
      setBrand((prev) => ({ ...prev, logo_url: dataUrl }))
    } catch (err) {
      toast.notify({ tone: 'danger', title: extractErrorText(err, t('subsite.workspace.brand.logoReadFailed')) })
    } finally {
      e.target.value = ''
    }
  }

  const saveBranding = async () => {
    const trimmedLogo = brand.logo_url.trim()
    if (trimmedLogo && !isValidSubsiteLogoURL(trimmedLogo)) {
      toast.notify({ tone: 'danger', title: t('subsite.workspace.brand.logoInvalidUrl') })
      return
    }
    setSaving(true)
    try {
      await subsiteAdminDomain.updateBrand({
        ...brand,
        logo_url: trimmedLogo,
        ticket_min_balance: Math.max(0, Math.round((Number(brand.ticket_min_balance) || 0) * 100) / 100),
      })
      toast.notify({ tone: 'success', title: t('subsite.workspace.brand.saveSuccess') })
      syncedIdRef.current = ''
      await loadOverview(false)
    } catch (err) {
      toast.notify({ tone: 'danger', title: extractErrorText(err, 'Failed to save branding') })
    } finally {
      setSaving(false)
    }
  }

  const handleLoginMediaUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingMedia(true)
    try {
      const updated = await subsiteAdminDomain.uploadLoginMedia(file)
      setBrand((prev) => ({
        ...prev,
        login_media_url: updated.login_media_url || '',
        login_media_type:
          updated.login_media_type === 'image' || updated.login_media_type === 'video'
            ? updated.login_media_type
            : '',
      }))
      toast.notify({ tone: 'success', title: t('subsite.workspace.brand.loginMediaUploaded') })
    } catch (err) {
      toast.notify({ tone: 'danger', title: extractErrorText(err, 'Failed to upload login media') })
    } finally {
      setUploadingMedia(false)
      e.target.value = ''
    }
  }

  const handleDeleteLoginMedia = async () => {
    setUploadingMedia(true)
    try {
      await subsiteAdminDomain.deleteLoginMedia()
      setBrand((prev) => ({ ...prev, login_media_url: '', login_media_type: '' }))
      toast.notify({ tone: 'success', title: t('subsite.workspace.brand.loginMediaDeleted') })
    } catch (err) {
      toast.notify({ tone: 'danger', title: extractErrorText(err, 'Failed to delete login media') })
    } finally {
      setUploadingMedia(false)
    }
  }

  const saveSmtp = async () => {
    setSmtpSaving(true)
    try {
      await subsiteAdminDomain.updateSMTP({
        enabled: smtp.enabled,
        host: smtp.host.trim(),
        port: Number(smtp.port) || 465,
        username: smtp.username.trim(),
        password: smtp.password || undefined,
        clear_password: smtp.clear_password,
        from_email: smtp.from_email.trim(),
        from_name: smtp.from_name.trim(),
        use_tls: smtp.use_tls,
      })
      toast.notify({ tone: 'success', title: t('subsite.workspace.brand.smtpSaved') })
      syncedIdRef.current = ''
      await loadOverview(false)
    } catch (err) {
      toast.notify({ tone: 'danger', title: extractErrorText(err, 'Failed to save SMTP config') })
    } finally {
      setSmtpSaving(false)
    }
  }

  const testSmtpConn = async () => {
    setSmtpTesting(true)
    try {
      const res = await subsiteAdminDomain.testSMTPConnection({
        host: smtp.host.trim(),
        port: Number(smtp.port) || 465,
        username: smtp.username.trim(),
        password: smtp.password || undefined,
        from_email: smtp.from_email.trim(),
        from_name: smtp.from_name.trim(),
        use_tls: smtp.use_tls,
      })
      toast.notify({ tone: 'success', title: res.message || t('subsite.workspace.brand.smtpConnSuccess') })
    } catch (err) {
      toast.notify({ tone: 'danger', title: extractErrorText(err, 'SMTP connection failed') })
    } finally {
      setSmtpTesting(false)
    }
  }

  const sendSmtpTest = async () => {
    if (!smtpTestEmail.trim()) return
    setSmtpTesting(true)
    try {
      const res = await subsiteAdminDomain.sendTestEmail({
        host: smtp.host.trim(),
        port: Number(smtp.port) || 465,
        username: smtp.username.trim(),
        password: smtp.password || undefined,
        from_email: smtp.from_email.trim(),
        from_name: smtp.from_name.trim(),
        use_tls: smtp.use_tls,
        email: smtpTestEmail.trim(),
      })
      toast.notify({ tone: 'success', title: res.message || t('subsite.workspace.brand.smtpSendSuccess') })
    } catch (err) {
      toast.notify({ tone: 'danger', title: extractErrorText(err, 'Failed to send test email') })
    } finally {
      setSmtpTesting(false)
    }
  }

  const handleAddDomain = async () => {
    const val = newDomain.trim()
    if (!val) return
    setSaving(true)
    try {
      await subsiteAdminDomain.addDomain(val)
      setNewDomain('')
      toast.notify({ tone: 'success', title: t('subsite.workspace.domains.addedSuccess') })
      await loadOverview(false)
    } catch (err) {
      toast.notify({ tone: 'danger', title: extractErrorText(err, 'Failed to add domain') })
    } finally {
      setSaving(false)
    }
  }

  const verifyDns = async (dom: SubsiteDomain) => {
    setBusyDomainId(dom.id)
    try {
      const res = await subsiteAdminDomain.verifyDomainDNS(dom.id)
      if (res.verified) {
        const msg = t('subsite.workspace.domains.verifiedOk', { method: res.method || 'txt+cname' })
        recordDiag(dom.id, true, msg)
        toast.notify({ tone: 'success', title: msg })
        await loadOverview(false)
      } else if (res.txt_verified === false || (res.txt_verified == null && Boolean(dom.verify_token))) {
        const msg = t('subsite.workspace.domains.verifiedMissingTxt', {
          host: res.txt_host || `_ohlao-verify.${dom.domain}`,
          value: res.txt_value || `ohlao-verify=${dom.verify_token || ''}`,
        })
        recordDiag(dom.id, false, msg)
        toast.notify({ tone: 'warning', title: msg })
      } else {
        const msg = t('subsite.workspace.domains.verifiedRoutingPending', {
          target: res.cname_target || overview?.cname_target || 'CNAME',
          resolved: res.resolved_target || '-',
        })
        recordDiag(dom.id, false, msg)
        toast.notify({ tone: 'warning', title: msg })
      }
    } catch (err) {
      const msg = extractErrorText(err, 'DNS verification failed')
      recordDiag(dom.id, false, msg)
      toast.notify({ tone: 'danger', title: msg })
    } finally {
      setBusyDomainId(null)
    }
  }

  const checkCname = async (dom: SubsiteDomain) => {
    setBusyDomainId(dom.id)
    try {
      const res = await subsiteAdminDomain.checkDomainCNAME(dom.id)
      const msg = res.matched
        ? t('subsite.workspace.domains.cnameMatched', {
            method: res.match_method || 'cname',
            resolved: res.resolved_target || res.cname_target,
          })
        : t('subsite.workspace.domains.cnameNotMatched', {
            target: res.cname_target || '-',
            resolved: res.resolved_target || res.detail || '-',
          })
      recordDiag(dom.id, res.matched, msg)
      toast.notify({ tone: res.matched ? 'success' : 'warning', title: msg })
    } catch (err) {
      const msg = extractErrorText(err, 'CNAME check failed')
      recordDiag(dom.id, false, msg)
      toast.notify({ tone: 'danger', title: msg })
    } finally {
      setBusyDomainId(null)
    }
  }

  const checkHttps = async (dom: SubsiteDomain) => {
    setBusyDomainId(dom.id)
    try {
      const res = await subsiteAdminDomain.checkDomainHTTPS(dom.id)
      const msg = res.reachable
        ? t('subsite.workspace.domains.httpsReachable', { code: res.status_code ?? 200 })
        : t('subsite.workspace.domains.httpsNotReady', { detail: res.detail || res.error_code || 'error' })
      recordDiag(dom.id, res.reachable, msg)
      toast.notify({ tone: res.reachable ? 'success' : 'warning', title: msg })
      await loadOverview(false)
    } catch (err) {
      const msg = extractErrorText(err, 'HTTPS probe failed')
      recordDiag(dom.id, false, msg)
      toast.notify({ tone: 'danger', title: msg })
    } finally {
      setBusyDomainId(null)
    }
  }

  const setPrimary = async (dom: SubsiteDomain) => {
    try {
      await subsiteAdminDomain.setPrimaryDomain(dom.id)
      toast.notify({ tone: 'success', title: t('subsite.workspace.domains.setPrimarySuccess') })
      await loadOverview(false)
    } catch (err) {
      toast.notify({ tone: 'danger', title: extractErrorText(err, 'Failed to set primary domain') })
    }
  }

  const confirmDeleteDomain = async () => {
    if (!pendingDeleteDomain) return
    const target = pendingDeleteDomain
    setPendingDeleteDomain(null)
    try {
      await subsiteAdminDomain.deleteDomain(target.id)
      toast.notify({ tone: 'success', title: t('subsite.workspace.domains.deletedSuccess') })
      await loadOverview(false)
    } catch (err) {
      toast.notify({ tone: 'danger', title: extractErrorText(err, 'Failed to delete domain') })
    }
  }

  const homeThemes = useMemo(
    () => [
      { id: 'flagship' as const, title: t('subsite.workspace.brand.homeThemeCardFlagshipTitle'), desc: t('subsite.workspace.brand.homeThemeCardFlagshipDesc') },
      { id: 'classic' as const, title: t('subsite.workspace.brand.homeThemeCardClassicTitle'), desc: t('subsite.workspace.brand.homeThemeCardClassicDesc') },
      { id: 'terminal' as const, title: t('subsite.workspace.brand.homeThemeCardTerminalTitle'), desc: t('subsite.workspace.brand.homeThemeCardTerminalDesc') },
      { id: 'editorial' as const, title: t('subsite.workspace.brand.homeThemeCardEditorialTitle'), desc: t('subsite.workspace.brand.homeThemeCardEditorialDesc') },
      { id: 'custom' as const, title: t('subsite.workspace.brand.homeThemeCardCustomTitle'), desc: t('subsite.workspace.brand.homeThemeCardCustomDesc') },
    ],
    [t],
  )

  const primaryDomainUrl = useMemo(() => {
    const list = overview?.domains || []
    const primary = list.find((d) => d.is_primary && d.status === 'active') || list.find((d) => d.status === 'active')
    return primary?.domain ? `https://${primary.domain}` : ''
  }, [overview])

  if (!overview) return null

  const hasValidLogo = Boolean(brand.logo_url.trim()) && isValidSubsiteLogoURL(brand.logo_url)
  const resolvedMediaType =
    brand.login_media_type === 'video' || /\.(mp4|webm)(\?|$)/i.test(brand.login_media_url) ? 'video' : 'image'

  return (
    <div className="subsite-stack">
      <div className="subsite-between">
        <UiSegmentedControl
          value={siteTab}
          size="sm"
          label={t('nav.subsiteSite')}
          options={[
            { value: 'brand', label: t('subsite.workspace.tabs.brand') },
            { value: 'domains', label: `${t('subsite.workspace.tabs.domains')} (${overview.domains.length})` },
            { value: 'smtp', label: t('subsite.workspace.brand.smtpCardTitle') },
          ]}
          onValueChange={(v) => selectTab(v as SiteTab)}
        />
        {primaryDomainUrl ? (
          <a href={primaryDomainUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
            <ExternalLink size={13} />
            <span>{isZh ? '访问主域名' : 'Open Primary Domain'}</span>
          </a>
        ) : null}
      </div>

      {siteTab === 'brand' ? (
        <section className="pearl-account-surface subsite-pad subsite-stack">
          <div className="subsite-section-head">
            <div>
              <h2>{t('subsite.workspace.tabs.brand')}</h2>
              <p>{t('subsite.workspace.subtitle')}</p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={saving || isReadOnly}
              onClick={() => void saveBranding()}
            >
              {saving ? t('common.saving') : t('subsite.common.save')}
            </button>
          </div>

          <div className="subsite-form-grid">
            <label className="subsite-field">
              <span>{t('subsite.workspace.brand.siteName')}</span>
              <input
                type="text"
                className="input"
                disabled={isReadOnly}
                value={brand.site_name}
                onChange={(e) => setBrand((p) => ({ ...p, site_name: e.target.value }))}
              />
            </label>
            <label className="subsite-field">
              <span>{t('subsite.workspace.brand.siteSubtitle')}</span>
              <input
                type="text"
                className="input"
                disabled={isReadOnly}
                value={brand.site_subtitle}
                onChange={(e) => setBrand((p) => ({ ...p, site_subtitle: e.target.value }))}
              />
            </label>
            <label className="subsite-field">
              <span>{t('subsite.workspace.brand.contactUrl')}</span>
              <input
                type="text"
                className="input"
                disabled={isReadOnly}
                value={brand.contact_url}
                onChange={(e) => setBrand((p) => ({ ...p, contact_url: e.target.value }))}
              />
            </label>
            <label className="subsite-field">
              <span>{t('subsite.workspace.brand.footerText')}</span>
              <input
                type="text"
                className="input"
                disabled={isReadOnly}
                value={brand.footer_text}
                onChange={(e) => setBrand((p) => ({ ...p, footer_text: e.target.value }))}
              />
            </label>
          </div>

          {/* Logo upload + URL */}
          <div className="subsite-soft-panel subsite-stack-sm">
            <div className="subsite-between">
              <strong style={{ fontSize: 13 }}>{t('subsite.workspace.brand.logoUrl')}</strong>
              <div className="subsite-inline-actions">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  hidden
                  onChange={(e) => void handleLogoFile(e)}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isReadOnly}
                  onClick={() => logoInputRef.current?.click()}
                >
                  <Upload size={13} />
                  <span>{isZh ? '上传图标' : 'Upload Logo'}</span>
                </button>
                {brand.logo_url ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={isReadOnly}
                    onClick={() => setBrand((p) => ({ ...p, logo_url: '' }))}
                  >
                    <Trash2 size={13} />
                  </button>
                ) : null}
              </div>
            </div>
            <div className="subsite-logo-row">
              <div className="subsite-logo-preview">
                {hasValidLogo ? <img src={brand.logo_url} alt="Logo" /> : <ImageIcon size={20} />}
              </div>
              <input
                type="text"
                className="input"
                disabled={isReadOnly}
                placeholder="https://... 或上传 PNG/JPG/WebP/GIF（<=300KB）"
                value={brand.logo_url}
                onChange={(e) => setBrand((p) => ({ ...p, logo_url: e.target.value }))}
              />
            </div>
          </div>

          {/* Home theme selector */}
          <div className="subsite-stack-sm">
            <strong style={{ fontSize: 13 }}>{t('subsite.workspace.brand.homeThemeLabel')}</strong>
            <div className="subsite-theme-cards">
              {homeThemes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={isReadOnly}
                  className={`subsite-theme-card${brand.home_theme === item.id ? ' is-selected' : ''}`}
                  onClick={() => setBrand((p) => ({ ...p, home_theme: item.id }))}
                >
                  <strong>{item.title}</strong>
                  <span>{item.desc}</span>
                </button>
              ))}
            </div>
            {brand.home_theme === 'custom' ? (
              <label className="subsite-field">
                <span>{t('subsite.workspace.brand.homeCustomUrlLabel')}</span>
                <input
                  type="url"
                  className="input"
                  disabled={isReadOnly}
                  placeholder="https://..."
                  value={brand.home_custom_url}
                  onChange={(e) => setBrand((p) => ({ ...p, home_custom_url: e.target.value }))}
                />
              </label>
            ) : null}
          </div>

          {/* Default appearance & payment mode */}
          <div className="subsite-form-grid">
            <div className="subsite-field">
              <span>{t('subsite.workspace.brand.defaultThemePaletteLabel')}</span>
              <UiSelect
                label={t('subsite.workspace.brand.defaultThemePaletteLabel')}
                hideLabel
                disabled={isReadOnly}
                value={brand.default_theme_palette}
                options={PALETTE_PRESETS.map((p) => ({
                  value: p.id,
                  label: isZh ? p.labelZh : p.labelEn,
                }))}
                onValueChange={(val) => setBrand((p) => ({ ...p, default_theme_palette: val }))}
              />
            </div>

            <div className="subsite-field">
              <span>{t('subsite.workspace.brand.defaultThemeModeLabel')}</span>
              <div className="subsite-inline-actions">
                {[
                  { v: '' as const, label: t('subsite.workspace.brand.defaultThemeModeSystem'), Icon: Monitor },
                  { v: 'light' as const, label: t('subsite.workspace.brand.defaultThemeModeLight'), Icon: Sun },
                  { v: 'dark' as const, label: t('subsite.workspace.brand.defaultThemeModeDark'), Icon: Moon },
                ].map(({ v, label, Icon }) => (
                  <button
                    key={v || 'sys'}
                    type="button"
                    disabled={isReadOnly}
                    className={`btn btn-sm ${brand.default_theme_mode === v ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setBrand((p) => ({ ...p, default_theme_mode: v }))}
                  >
                    <Icon size={13} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="subsite-field">
              <span>{t('subsite.workspace.brand.paymentModeTitle')}</span>
              <UiSelect
                label={t('subsite.workspace.brand.paymentModeTitle')}
                hideLabel
                disabled={isReadOnly}
                value={brand.payment_mode}
                options={[
                  { value: 'platform', label: t('subsite.workspace.brand.paymentModePlatform') },
                  { value: 'redeem_only', label: t('subsite.workspace.brand.paymentModeRedeemOnly') },
                ]}
                onValueChange={(val) =>
                  setBrand((p) => ({
                    ...p,
                    payment_mode: val === 'redeem_only' ? 'redeem_only' : 'platform',
                  }))
                }
              />
            </div>

            <label className="subsite-field">
              <span>{t('subsite.workspace.brand.ticketMinBalance')}</span>
              <input
                type="number"
                step="0.01"
                min="0"
                className="input"
                disabled={isReadOnly}
                value={brand.ticket_min_balance}
                onChange={(e) => setBrand((p) => ({ ...p, ticket_min_balance: Number(e.target.value) || 0 }))}
              />
            </label>

            {brand.payment_mode === 'redeem_only' ? (
              <label className="subsite-field subsite-span-full">
                <span>{t('subsite.workspace.brand.externalPurchaseUrlLabel')}</span>
                <input
                  type="url"
                  className="input"
                  disabled={isReadOnly}
                  placeholder="https://..."
                  value={brand.external_purchase_url}
                  onChange={(e) => setBrand((p) => ({ ...p, external_purchase_url: e.target.value }))}
                />
              </label>
            ) : null}

            <label className="subsite-field subsite-span-full">
              <span>{t('subsite.workspace.brand.modelPlazaDesc')}</span>
              <textarea
                className="input"
                rows={3}
                disabled={isReadOnly}
                value={brand.model_plaza_description}
                onChange={(e) => setBrand((p) => ({ ...p, model_plaza_description: e.target.value }))}
              />
            </label>
          </div>

          {/* Feature toggles */}
          <div className="subsite-toggle-list">
            <label className="subsite-toggle-row">
              <div>
                <strong>{t('subsite.workspace.brand.showMainAnnouncements')}</strong>
              </div>
              <UiSwitch
                label={t('subsite.workspace.brand.showMainAnnouncements')}
                hideLabel
                checked={brand.show_main_announcements}
                disabled={isReadOnly}
                onCheckedChange={(v) => setBrand((p) => ({ ...p, show_main_announcements: v }))}
              />
            </label>
            {overview.subsite.allow_studio ? (
              <label className="subsite-toggle-row">
                <div>
                  <strong>{t('nav.creativeStudio')}</strong>
                </div>
                <UiSwitch
                  label={t('nav.creativeStudio')}
                  hideLabel
                  checked={brand.studio_enabled}
                  disabled={isReadOnly}
                  onCheckedChange={(v) => setBrand((p) => ({ ...p, studio_enabled: v }))}
                />
              </label>
            ) : null}
            {overview.subsite.allow_game ? (
              <label className="subsite-toggle-row">
                <div>
                  <strong>{t('nav.haolema')}</strong>
                </div>
                <UiSwitch
                  label={t('nav.haolema')}
                  hideLabel
                  checked={brand.game_enabled}
                  disabled={isReadOnly}
                  onCheckedChange={(v) => setBrand((p) => ({ ...p, game_enabled: v }))}
                />
              </label>
            ) : null}
          </div>

          {/* Login showcase media */}
          <div className="subsite-soft-panel subsite-stack-sm">
            <div className="subsite-between">
              <div>
                <strong style={{ fontSize: 13 }}>{t('subsite.workspace.brand.loginMediaTitle')}</strong>
                <p className="subsite-muted-note" style={{ margin: '2px 0 0' }}>
                  {t('subsite.workspace.brand.loginMediaHint')}
                </p>
              </div>
              <div className="subsite-inline-actions">
                <input
                  ref={loginMediaInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"
                  hidden
                  onChange={(e) => void handleLoginMediaUpload(e)}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isReadOnly || uploadingMedia}
                  onClick={() => loginMediaInputRef.current?.click()}
                >
                  <Upload size={13} />
                  <span>{uploadingMedia ? t('subsite.common.loading') : isZh ? '上传封面' : 'Upload Media'}</span>
                </button>
                {brand.login_media_url ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={isReadOnly || uploadingMedia}
                    onClick={() => void handleDeleteLoginMedia()}
                  >
                    <Trash2 size={13} />
                  </button>
                ) : null}
              </div>
            </div>
            {brand.login_media_url ? (
              <div className="subsite-media-preview">
                {resolvedMediaType === 'video' ? (
                  <video src={brand.login_media_url} muted loop autoPlay playsInline />
                ) : (
                  <img src={brand.login_media_url} alt="Login media" />
                )}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {siteTab === 'domains' ? (
        <section className="pearl-account-surface subsite-pad subsite-stack">
          <div className="subsite-section-head">
            <div>
              <h2>{t('subsite.workspace.tabs.domains')}</h2>
              <p>{t('subsite.workspace.domains.cnameGuideDesc')}</p>
            </div>
            {overview.cname_target ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm font-mono"
                onClick={() => void copyValue(overview.cname_target)}
              >
                <Copy size={13} />
                <span>CNAME: {overview.cname_target}</span>
              </button>
            ) : null}
          </div>

          <div className="subsite-inline-form">
            <input
              type="text"
              className="input"
              disabled={isReadOnly || saving}
              placeholder={t('subsite.workspace.domains.addPlaceholder')}
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAddDomain()
              }}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isReadOnly || saving || !newDomain.trim()}
              onClick={() => void handleAddDomain()}
            >
              <Plus size={14} />
              <span>{t('subsite.workspace.domains.addBtn')}</span>
            </button>
          </div>

          {!overview.domains.length ? (
            <p className="subsite-muted-note">{t('subsite.common.empty')}</p>
          ) : (
            <div className="subsite-stack-sm">
              {overview.domains.map((dom) => {
                const busy = busyDomainId === dom.id
                const diag = diagnostics[dom.id]
                const txtHost = `_ohlao-verify.${dom.domain}`
                const txtVal = `ohlao-verify=${dom.verify_token}`
                return (
                  <article key={dom.id} className="subsite-soft-panel subsite-stack-sm">
                    <div className="subsite-between">
                      <div className="subsite-inline-actions">
                        <strong className="font-mono">{dom.domain}</strong>
                        {dom.is_primary ? (
                          <UiBadge tone="info">{t('subsite.workspace.domains.primaryBadge')}</UiBadge>
                        ) : null}
                        <UiBadge tone={dom.status === 'active' ? 'success' : 'warning'}>
                          {domainStatusLabel(dom.status)}
                        </UiBadge>
                        <UiBadge tone={dom.cert_status === 'active' ? 'success' : 'neutral'}>
                          TLS: {certStatusLabel(dom.cert_status)}
                        </UiBadge>
                      </div>
                      <div className="subsite-inline-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy || isReadOnly}
                          onClick={() => void verifyDns(dom)}
                        >
                          {t('subsite.workspace.domains.verifyDns')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy}
                          onClick={() => void checkCname(dom)}
                        >
                          CNAME
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy}
                          onClick={() => void checkHttps(dom)}
                        >
                          HTTPS
                        </button>
                        {dom.status === 'active' && !dom.is_primary ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isReadOnly}
                            onClick={() => void setPrimary(dom)}
                          >
                            {t('subsite.workspace.domains.setPrimary')}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={isReadOnly}
                          onClick={() => setPendingDeleteDomain(dom)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {dom.verify_token ? (
                      <div className="subsite-dns-records">
                        <button
                          type="button"
                          className="subsite-copy-chip font-mono"
                          onClick={() => void copyValue(txtHost)}
                        >
                          <span>TXT Host: {txtHost}</span>
                          <Copy size={12} />
                        </button>
                        <button
                          type="button"
                          className="subsite-copy-chip font-mono"
                          onClick={() => void copyValue(txtVal)}
                        >
                          <span>TXT Value: {txtVal}</span>
                          <Copy size={12} />
                        </button>
                      </div>
                    ) : null}

                    {diag ? (
                      <div className={`subsite-banner ${diag.ok ? 'is-success' : 'is-warning'}`}>
                        [{diag.checkedAt}] {diag.message}
                      </div>
                    ) : null}
                  </article>
                )
              })}
            </div>
          )}
        </section>
      ) : null}

      {siteTab === 'smtp' ? (
        <section className="pearl-account-surface subsite-pad subsite-stack">
          <div className="subsite-section-head">
            <div>
              <h2>{t('subsite.workspace.brand.smtpCardTitle')}</h2>
              <p>{t('subsite.workspace.brand.smtpCardDesc')}</p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={smtpSaving || isReadOnly}
              onClick={() => void saveSmtp()}
            >
              {smtpSaving ? t('common.saving') : t('subsite.common.save')}
            </button>
          </div>

          <label className="subsite-toggle-row">
            <strong>{t('subsite.workspace.brand.smtpEnabledLabel')}</strong>
            <UiSwitch
              label={t('subsite.workspace.brand.smtpEnabledLabel')}
              hideLabel
              checked={smtp.enabled}
              disabled={isReadOnly}
              onCheckedChange={(v) => setSmtp((p) => ({ ...p, enabled: v }))}
            />
          </label>

          <div className="subsite-form-grid">
            <label className="subsite-field">
              <span>SMTP Host</span>
              <input
                type="text"
                className="input"
                disabled={isReadOnly}
                value={smtp.host}
                onChange={(e) => setSmtp((p) => ({ ...p, host: e.target.value }))}
              />
            </label>
            <label className="subsite-field">
              <span>Port</span>
              <input
                type="number"
                className="input"
                disabled={isReadOnly}
                value={smtp.port}
                onChange={(e) => setSmtp((p) => ({ ...p, port: Number(e.target.value) || 465 }))}
              />
            </label>
            <label className="subsite-field">
              <span>Username</span>
              <input
                type="text"
                className="input"
                disabled={isReadOnly}
                value={smtp.username}
                onChange={(e) => setSmtp((p) => ({ ...p, username: e.target.value }))}
              />
            </label>
            <label className="subsite-field">
              <span>
                Password{' '}
                {overview.subsite.smtp_password_configured ? (isZh ? '（已配置，留空不改）' : '(configured)') : ''}
              </span>
              <input
                type="password"
                className="input"
                disabled={isReadOnly}
                value={smtp.password}
                onChange={(e) => setSmtp((p) => ({ ...p, password: e.target.value, clear_password: false }))}
              />
            </label>
            <label className="subsite-field">
              <span>From Email</span>
              <input
                type="email"
                className="input"
                disabled={isReadOnly}
                value={smtp.from_email}
                onChange={(e) => setSmtp((p) => ({ ...p, from_email: e.target.value }))}
              />
            </label>
            <label className="subsite-field">
              <span>From Name</span>
              <input
                type="text"
                className="input"
                disabled={isReadOnly}
                value={smtp.from_name}
                onChange={(e) => setSmtp((p) => ({ ...p, from_name: e.target.value }))}
              />
            </label>
          </div>

          <label className="subsite-toggle-row">
            <strong>TLS / SSL</strong>
            <UiSwitch
              label="TLS / SSL"
              hideLabel
              checked={smtp.use_tls}
              disabled={isReadOnly}
              onCheckedChange={(v) => setSmtp((p) => ({ ...p, use_tls: v }))}
            />
          </label>

          <div className="subsite-inline-form">
            <input
              type="email"
              className="input"
              placeholder={isZh ? '测试收件邮箱' : 'Test recipient email'}
              value={smtpTestEmail}
              onChange={(e) => setSmtpTestEmail(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={smtpTesting || !smtp.host.trim()}
              onClick={() => void testSmtpConn()}
            >
              <Mail size={13} />
              <span>{t('subsite.workspace.brand.smtpTestConn')}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={smtpTesting || !smtp.host.trim() || !smtpTestEmail.trim()}
              onClick={() => void sendSmtpTest()}
            >
              <Send size={13} />
              <span>{t('subsite.workspace.brand.smtpSendTest')}</span>
            </button>
          </div>
        </section>
      ) : null}

      <UiDialog
        open={Boolean(pendingDeleteDomain)}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteDomain(null)
        }}
        title={t('subsite.workspace.domains.deleteTitle')}
      >
        <p style={{ marginBottom: 16 }}>
          {t('subsite.workspace.domains.deleteConfirm', { domain: pendingDeleteDomain?.domain || '' })}
        </p>
        <div className="subsite-dialog-footer">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPendingDeleteDomain(null)}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void confirmDeleteDomain()}>
            {t('common.delete')}
          </button>
        </div>
      </UiDialog>
    </div>
  )
}

export function SubsiteSitePage() {
  const { t } = useLocale()
  return (
    <SubsiteWorkspaceShell pageTitle={t('nav.subsiteSite')}>
      <SubsiteSiteContent />
    </SubsiteWorkspaceShell>
  )
}
