/**
 * /affiliate/rebates — 1:1 mirror of Vue AffiliateRebatesView.vue + PearlAffiliateRebates.vue.
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ReceiptText, RotateCw } from 'lucide-react'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlPagination } from '@/components/PearlPagination'
import { PearlDateRangePicker } from '@/components/PearlDatePicker'
import { affiliateDomain, formatRebateUSD } from '@/api/domains/affiliate'
import { formatDateTime } from '@/lib/format'

export function AffiliateRebatesPanel() {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const copy = isZh
    ? {
        title: '返现记录',
        refresh: '刷新返现记录',
        range: '筛选范围',
        count: '笔',
        total: '返现合计',
        user: '被邀请人',
        amount: '返现金额',
        source: '来源',
        date: '返现时间',
        frozen: '冻结至',
        order: '订单充值',
        other: '兑换码 / 赠款返利',
        deleted: '已删除用户',
        empty: '暂无返现记录',
        failed: '返现记录加载失败',
        retry: '重试',
        loading: '正在加载返现记录…',
      }
    : {
        title: 'Cashback history',
        refresh: 'Refresh cashback history',
        range: 'Filtered results',
        count: 'records',
        total: 'Total cashback',
        user: 'Invitee',
        amount: 'Cashback',
        source: 'Source',
        date: 'Accrued at',
        frozen: 'Frozen until',
        order: 'Order recharge',
        other: 'Non-order accrual',
        deleted: 'Deleted user',
        empty: 'No cashback records',
        failed: 'Could not load cashback history',
        retry: 'Retry',
        loading: 'Loading cashback history…',
      }

  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const query = useQuery({
    queryKey: ['affiliate-rebates', page, pageSize, start, end],
    queryFn: ({ signal }) =>
      affiliateDomain.getMyRebates(
        {
          page,
          page_size: pageSize,
          start_at: start || undefined,
          end_at: end || undefined,
        },
        signal,
      ),
  })

  const data = query.data

  return (
    <section className="pearl-account-surface rebate-history" aria-label={copy.title}>
      <header className="rebate-heading">
        <h2>
          <ReceiptText size={16} />
          {copy.title}
        </h2>
        <div className="rebate-summary" aria-busy={query.isFetching}>
          <span>
            {copy.range} <b>{data?.total != null ? data.total.toLocaleString() : '—'}</b> {copy.count}
          </span>
          <span>
            {copy.total}{' '}
            <strong style={{ color: 'var(--success)' }}>
              {data ? formatRebateUSD(data.total_rebate) : '—'}
            </strong>
          </span>
        </div>
      </header>
      <div className="rebate-filters">
        <PearlDateRangePicker
          size="sm"
          allowClear
          startDate={start}
          endDate={end}
          placeholder={isZh ? '按日期范围筛选' : 'Filter by date range'}
          ariaLabel={copy.range}
          onChange={(nextStart, nextEnd) => {
            setStart(nextStart)
            setEnd(nextEnd)
            setPage(1)
          }}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ height: 30, minHeight: 30 }}
          aria-label={copy.refresh}
          title={copy.refresh}
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RotateCw size={14} className={query.isFetching ? 'animate-spin' : undefined} />
        </button>
      </div>

      {query.isLoading ? (
        <div className="rebate-state" role="status">
          {copy.loading}
        </div>
      ) : query.isError ? (
        <div className="rebate-state" role="alert">
          <span>{copy.failed}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void query.refetch()}>
            {copy.retry}
          </button>
        </div>
      ) : !data?.items.length ? (
        <div className="rebate-state">{copy.empty}</div>
      ) : (
        <div className="pearl-affiliate-table">
          <table className="b3-table">
            <thead>
              <tr>
                <th>{copy.user}</th>
                <th>{copy.source}</th>
                <th style={{ textAlign: 'right' }}>{copy.amount}</th>
                <th>{copy.date}</th>
                <th>{copy.frozen}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.ledger_id}>
                  <td data-cell="primary" data-label={copy.user}>
                    {item.invitee_email || item.invitee_username || copy.deleted}
                  </td>
                  <td data-label={copy.source}>
                    {item.source === 'order' ? copy.order : copy.other}
                  </td>
                  <td data-label={copy.amount} style={{ textAlign: 'right' }} className="rebate-amount">
                    {formatRebateUSD(item.rebate_amount)}
                  </td>
                  <td data-label={copy.date}>{formatDateTime(item.created_at)}</td>
                  <td data-label={copy.frozen}>
                    {item.frozen_until ? formatDateTime(item.frozen_until) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.total > 0 && (
        <PearlPagination
          page={data.page}
          pageSize={data.page_size}
          total={data.total}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s)
            setPage(1)
          }}
        />
      )}
    </section>
  )
}

function AffiliateRebatesContent() {
  const { t } = useLocale()
  return (
    <PearlAccountPage title={t('nav.cashbackHistory')}>
      <AffiliateRebatesPanel />
    </PearlAccountPage>
  )
}

export function AffiliateRebatesPage() {
  return (
    <PearlWorkspaceShell>
      <AffiliateRebatesContent />
    </PearlWorkspaceShell>
  )
}
