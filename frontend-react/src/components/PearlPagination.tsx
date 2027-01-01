import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLocale } from '@/app/useLocale'
import { PearlSelect } from '@/components/PearlSelect'

const PAGE_SIZES = [10, 20, 50, 100] as const

export function PearlPagination({
  page,
  total,
  pageSize,
  onPageChange,
  onPageSizeChange,
  className = '',
}: {
  page: number
  total: number
  pageSize: number
  onPageChange: (nextPage: number) => void
  onPageSizeChange?: (nextSize: number) => void
  className?: string
}) {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)))
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1
  const end = Math.min(total, page * pageSize)

  const pages: number[] = []
  const minP = Math.max(1, page - 2)
  const maxP = Math.min(totalPages, minP + 4)
  for (let p = Math.max(1, maxP - 4); p <= maxP; p++) pages.push(p)

  return (
    <div className={`pearl-pagination ${className}`}>
      <span className="pearl-pagination-info">
        {isZh
          ? `第 ${start}–${end} 条，共 ${total} 条`
          : `${start}–${end} of ${total}`}
      </span>
      <div className="pearl-pagination-controls">
        {onPageSizeChange ? (
          <div className="pearl-pagination-size">
            <span>{isZh ? '每页' : 'Per page'}</span>
            <PearlSelect
              size="sm"
              align="end"
              value={String(pageSize)}
              ariaLabel={isZh ? '每页条数' : 'Items per page'}
              options={PAGE_SIZES.map((s) => ({ value: String(s), label: String(s) }))}
              onChange={(val) => onPageSizeChange(Number(val))}
              style={{ width: 68, minWidth: 64 }}
            />
          </div>
        ) : null}
        <div className="pearl-pagination-pages" role="navigation" aria-label={isZh ? '分页导航' : 'Pagination'}>
          <button
            type="button"
            className="pearl-page-btn"
            disabled={page <= 1}
            aria-label={isZh ? '上一页' : 'Previous'}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeft size={14} />
          </button>
          {pages.map((p) => (
            <button
              key={p}
              type="button"
              className={`pearl-page-btn${p === page ? ' is-active' : ''}`}
              aria-current={p === page ? 'page' : undefined}
              onClick={() => onPageChange(p)}
            >
              {p}
            </button>
          ))}
          <button
            type="button"
            className="pearl-page-btn"
            disabled={page >= totalPages}
            aria-label={isZh ? '下一页' : 'Next'}
            onClick={() => onPageChange(page + 1)}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>
  )
}
