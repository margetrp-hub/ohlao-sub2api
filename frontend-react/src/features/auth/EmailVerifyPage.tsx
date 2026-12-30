/**
 * /email-verify — 1:1 mirror of Vue EmailVerifyView.vue.
 */
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useToast } from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'
import { authDomain } from '@/api/domains/auth'
import { useAuthStore } from '@/stores/auth'
import { PearlAuthLayout } from './PearlAuthLayout'

interface RegisterSessionData {
  email: string
  password: string
  invitation_code?: string
  promo_code?: string
  aff_code?: string
}

export function EmailVerifyPage() {
  const { t } = useLocale()
  const toast = useToast()
  const navigate = useNavigate()
  const refreshFromStorage = useAuthStore((s) => s.refreshFromStorage)

  const [regData] = useState<RegisterSessionData | null>(() => {
    try {
      const raw = sessionStorage.getItem('register_data')
      return raw ? (JSON.parse(raw) as RegisterSessionData) : null
    } catch {
      return null
    }
  })

  const [code, setCode] = useState('')
  const [countdown, setCountdown] = useState(60)
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [codeSent, setCodeSent] = useState(false)

  useEffect(() => {
    if (countdown <= 0) return
    const timer = window.setInterval(() => {
      setCountdown((c) => (c > 0 ? c - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [countdown])

  async function handleVerify(e: FormEvent) {
    e.preventDefault()
    if (!regData || !code.trim() || loading) return
    setLoading(true)
    setErrorMessage('')
    try {
      await authDomain.register({
        email: regData.email,
        password: regData.password,
        verify_code: code.trim(),
        invitation_code: regData.invitation_code,
        promo_code: regData.promo_code,
        aff_code: regData.aff_code,
      })
      sessionStorage.removeItem('register_data')
      refreshFromStorage()
      toast.notify({ title: t('auth.accountCreatedSuccess', { siteName: '' }), tone: 'success' })
      void navigate('/dashboard', { replace: true })
    } catch (err) {
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('auth.verifyFailed'),
      )
    } finally {
      setLoading(false)
    }
  }

  async function handleResend() {
    if (!regData || sending || countdown > 0) return
    setSending(true)
    setErrorMessage('')
    try {
      const res = await authDomain.sendVerifyCode({ email: regData.email })
      setCountdown(res.countdown ?? 60)
      setCodeSent(true)
    } catch (err) {
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('auth.sendCodeFailed'),
      )
    } finally {
      setSending(false)
    }
  }

  return (
    <PearlAuthLayout
      title={t('auth.verifyYourEmail')}
      footer={
        <button
          type="button"
          className="pearl-auth-button"
          data-variant="quiet"
          onClick={() => void navigate('/register')}
        >
          <ArrowLeft size={15} />
          <span>{t('auth.backToRegistration')}</span>
        </button>
      }
    >
      <div className="pearl-auth-stack">
        <div className="pearl-auth-heading">
          <h2>{t('auth.verifyYourEmail')}</h2>
          {regData?.email && (
            <p>
              {t('auth.sendCodeDesc')}
              <span className="pearl-auth-success-email">{regData.email}</span>
            </p>
          )}
        </div>

        {!regData ? (
          <div className="pearl-auth-notice" data-tone="info">
            <div>
              <strong>{t('auth.sessionExpired')}</strong>
              <p>{t('auth.sessionExpiredDesc')}</p>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleVerify(e)} className="pearl-auth-form">
            {errorMessage && (
              <div className="pearl-auth-notice" role="alert">
                <div>{errorMessage}</div>
              </div>
            )}
            {codeSent && (
              <div className="pearl-auth-notice" data-tone="success">
                <div>{t('auth.codeSentSuccess')}</div>
              </div>
            )}
            <div className="pearl-auth-field">
              <div className="pearl-auth-label-row">
                <label htmlFor="verify-code">{t('auth.verificationCode')}</label>
              </div>
              <input
                id="verify-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                autoFocus
                className="pearl-auth-input font-mono"
                placeholder="000000"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <p className="pearl-auth-hint">{t('auth.verificationCodeHint')}</p>
            </div>

            <button
              type="submit"
              className="pearl-auth-button"
              disabled={loading || code.length < 6}
            >
              <span>{loading ? t('auth.verifying') : t('auth.verifyAndCreate')}</span>
              <ArrowRight size={16} />
            </button>

            <button
              type="button"
              className="pearl-auth-button"
              data-variant="quiet"
              disabled={sending || countdown > 0}
              onClick={() => void handleResend()}
            >
              {countdown > 0
                ? t('auth.resendCountdown', { countdown })
                : sending
                  ? t('auth.sendingCode')
                  : t('auth.resendCode')}
            </button>
          </form>
        )}
      </div>
    </PearlAuthLayout>
  )
}
