/**
 * IpGeoCell — 1:1 port of Vue frontend/src/components/common/IpGeoCell.vue.
 * Displays clickable "获取地区" lookup under each IP address in Usage Records,
 * cached 24h via localStorage and backed by get.geojs.io.
 */
import { RefreshCw } from 'lucide-react'
import { useLocale } from '@/app/useLocale'
import { fetchIpGeoOne, useIpGeoEntry } from '@/lib/ipGeoLookup'

export function IpGeoCell({ ip }: { ip: string }) {
  const { t } = useLocale()
  const entry = useIpGeoEntry(ip)

  if (entry.status === 'idle') {
    return (
      <div className="usage-ip-geo">
        <button
          type="button"
          className="usage-ip-geo-link"
          onClick={() => void fetchIpGeoOne(ip)}
        >
          {t('usage.ipGeo.fetch')}
        </button>
      </div>
    )
  }

  if (entry.status === 'loading') {
    return (
      <div className="usage-ip-geo is-loading">
        <RefreshCw size={11} className="usage-ip-geo-spin" aria-hidden="true" />
        <span>{t('usage.ipGeo.fetching')}</span>
      </div>
    )
  }

  if (entry.status === 'success') {
    const detail = entry.detail
    const tooltip = detail
      ? [
          detail.organization ? `${t('usage.ipGeo.detailOrg')}: ${detail.organization}` : '',
          detail.timezone ? `${t('usage.ipGeo.detailTimezone')}: ${detail.timezone}` : '',
          detail.accuracy != null ? `${t('usage.ipGeo.detailAccuracy')}: ${detail.accuracy}km` : '',
          detail.latitude && detail.longitude
            ? `${t('usage.ipGeo.detailCoordinates')}: ${detail.latitude}, ${detail.longitude}`
            : '',
        ]
          .filter(Boolean)
          .join('\n')
      : ''

    return (
      <div className="usage-ip-geo is-success">
        <button
          type="button"
          className="usage-ip-geo-result"
          title={tooltip}
          onClick={() =>
            window.open(
              `https://www.iplocation.net/ip-lookup?query=${encodeURIComponent(ip)}`,
              '_blank',
              'noopener,noreferrer',
            )
          }
        >
          {entry.label}
        </button>
        <button
          type="button"
          className="usage-ip-geo-refresh"
          title={t('usage.ipGeo.refreshTitle')}
          aria-label={t('usage.ipGeo.refreshTitle')}
          onClick={() => void fetchIpGeoOne(ip, true)}
        >
          <RefreshCw size={11} aria-hidden="true" />
        </button>
      </div>
    )
  }

  if (entry.status === 'error') {
    return (
      <div className="usage-ip-geo">
        <button
          type="button"
          className="usage-ip-geo-link is-error"
          onClick={() => void fetchIpGeoOne(ip)}
        >
          {t('usage.ipGeo.failed')}
        </button>
      </div>
    )
  }

  return <div className="usage-ip-geo is-private">{t('usage.ipGeo.private')}</div>
}
