import { useEffect, useRef, useState } from 'react'
import { WifiOff } from 'lucide-react'
import { useToast } from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'

/**
 * Lightweight network status indicator: stays 0-DOM when online,
 * shows a crisp non-blocking top pill when offline, and notifies once
 * when connectivity recovers.
 */
export function NetworkStatusBanner() {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const [offline, setOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  )
  const wasOfflineRef = useRef(offline)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleOffline = () => {
      wasOfflineRef.current = true
      setOffline(true)
    }
    const handleOnline = () => {
      setOffline(false)
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false
        toast.notify({
          tone: 'success',
          title: isZh ? '网络已恢复连接' : 'Back online',
        })
      }
    }
    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)
    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
  }, [isZh, toast])

  if (!offline) return null

  return (
    <div
      role="status"
      aria-live="assertive"
      className="pearl-network-banner"
      data-testid="network-offline-banner"
    >
      <WifiOff size={14} aria-hidden="true" />
      <span>
        {isZh
          ? '网络连接已断开，本地草稿已保留，恢复联网后可继续操作'
          : 'You are offline — local drafts are preserved until connection returns'}
      </span>
    </div>
  )
}
