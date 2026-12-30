/**
 * /* — 1:1 mirror of Vue frontend/src/views/NotFoundView.vue.
 */
import { useNavigate } from 'react-router'
import { ArrowLeft, Home } from 'lucide-react'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { useAuthStore } from '@/stores/auth'

export function NotFoundPage() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const navigate = useNavigate()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const isAdmin = useAuthStore((s) => s.isAdmin)

  const homePath = isAuthenticated ? (isAdmin ? '/admin/dashboard' : '/dashboard') : '/home'

  function goBack() {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      void navigate(-1)
    } else if (homePath.startsWith('/admin')) {
      window.location.assign(homePath)
    } else {
      void navigate(homePath)
    }
  }

  return (
    <div className="pearl-notfound-page">
      <section className="pearl-notfound-card">
        <p className="pearl-notfound-eyebrow">ERROR · 404</p>
        <div className="pearl-notfound-code" aria-hidden="true">
          404
        </div>
        <h1>{t('errors.pageNotFound')}</h1>
        <p className="pearl-notfound-desc">
          {isZh
            ? '你访问的页面不存在、已迁址或链接已失效，可返回上一页或回到控制台继续操作。'
            : "The page you're looking for doesn't exist or has been moved."}
        </p>
        <div className="pearl-notfound-actions">
          <button type="button" className="btn btn-secondary" onClick={goBack}>
            <ArrowLeft size={15} />
            {isZh ? '返回上一页' : 'Go Back'}
          </button>
          {homePath.startsWith('/admin') ? (
            <a href={homePath} className="btn btn-primary">
              <Home size={15} />
              {isZh ? '返回工作台' : 'Go to Dashboard'}
            </a>
          ) : (
            <PlaneLink to={homePath} className="btn btn-primary">
              <Home size={15} />
              {isAuthenticated
                ? isZh
                  ? '返回工作台'
                  : 'Go to Dashboard'
                : isZh
                  ? '回到首页'
                  : 'Back to Home'}
            </PlaneLink>
          )}
        </div>
        <p className="pearl-notfound-help">
          {isZh ? '需要帮助？查看' : 'Need help? Visit'}{' '}
          <PlaneLink to="/docs">{isZh ? '开发文档' : 'API Docs'}</PlaneLink>
          {isAuthenticated && (
            <>
              {isZh ? ' 或 ' : ' or '}
              <PlaneLink to="/tickets">{isZh ? '提交工单' : 'Support Tickets'}</PlaneLink>
            </>
          )}
        </p>
      </section>
    </div>
  )
}
