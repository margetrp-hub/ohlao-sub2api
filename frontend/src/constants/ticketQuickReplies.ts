import type { SupportTicket, TicketCategory } from '@/api/tickets'

export interface TicketQuickReplyTemplate {
  id: string
  labelZh: string
  labelEn: string
  bodyZh: string
  bodyEn: string
  categories?: TicketCategory[]
  resolveOnApply?: boolean
}

const TEMPLATES: TicketQuickReplyTemplate[] = [
  {
    id: 'billing-credited',
    labelZh: '已核实到账',
    labelEn: 'Order Credited',
    bodyZh: '您好，该笔订单已为您核实并处理到账，请刷新页面查看最新账户余额。如仍有疑问欢迎随时回复。',
    bodyEn: 'Hello, we have verified your order and credited the balance. Please refresh the page to check.',
    categories: ['billing'],
    resolveOnApply: true,
  },
  {
    id: 'billing-refunded',
    labelZh: '已处理退款',
    labelEn: 'Refund Processed',
    bodyZh: '您好，已为您核实并处理退款/额度退回，请查看账户余额或原支付渠道到账情况。',
    bodyEn: 'Hello, your refund has been processed. Please check your account balance or original payment channel.',
    categories: ['billing', 'other'],
    resolveOnApply: true,
  },
  {
    id: 'api-recovered',
    labelZh: '通道已恢复',
    labelEn: 'Channel Recovered',
    bodyZh: '您好，对应上游通道波动已为您切换并恢复正常，请重新发起请求测试观察。',
    bodyEn: 'Hello, the upstream channel fluctuation has been resolved. Please retry your request.',
    categories: ['api_error'],
    resolveOnApply: true,
  },
  {
    id: 'invoice-sent',
    labelZh: '发票已开具',
    labelEn: 'Invoice Issued',
    bodyZh: '您好，您的发票已开具并发送至预留接收邮箱，请注意查收邮件（含垃圾箱）。',
    bodyEn: 'Hello, your invoice has been issued and sent to the designated email address.',
    categories: ['invoice'],
    resolveOnApply: true,
  },
  {
    id: 'ip-whitelisted',
    labelZh: 'IP 已协助处理',
    labelEn: 'IP Updated',
    bodyZh: '您好，相关 IP 白名单配置已为您核查处理，请重新使用密钥发起调用确认。',
    bodyEn: 'Hello, the IP whitelist configuration has been updated. Please retry your API request.',
    categories: ['ip_whitelist', 'account'],
    resolveOnApply: true,
  },
  {
    id: 'resolved-general',
    labelZh: '已处理完毕',
    labelEn: 'Resolved',
    bodyZh: '您好，您反馈的问题已处理完毕，请刷新重试确认。如有其他需要请随时联系我们。',
    bodyEn: 'Hello, your issue has been resolved. Please refresh and verify. Feel free to reply if you need further help.',
    resolveOnApply: true,
  },
  {
    id: 'need-details',
    labelZh: '请补充信息',
    labelEn: 'Need Details',
    bodyZh: '您好，麻烦补充一下具体的报错截图、发生时间或相关订单号 / Request ID，方便我们第一时间为您定位处理。',
    bodyEn: 'Hello, could you please share the error screenshot, timestamp, or order/request ID so we can investigate promptly?',
    resolveOnApply: false,
  },
  {
    id: 'checking-now',
    labelZh: '正在核查中',
    labelEn: 'Investigating',
    bodyZh: '您好，已收到您的反馈，我们正在加紧核查处理中，有进展会第一时间在此回复您。',
    bodyEn: 'Hello, we have received your ticket and are investigating now. We will update you shortly.',
    resolveOnApply: false,
  },
]

export function getQuickRepliesForCategory(category?: TicketCategory | string): TicketQuickReplyTemplate[] {
  if (!category) return TEMPLATES.slice(0, 6)
  const matched = TEMPLATES.filter((item) => item.categories?.includes(category as TicketCategory))
  const general = TEMPLATES.filter((item) => !item.categories)
  const rest = TEMPLATES.filter(
    (item) => item.categories && !item.categories.includes(category as TicketCategory),
  )
  return [...matched, ...general, ...rest].slice(0, 6)
}

export function pickPreferredInitialTicket(items: SupportTicket[]): SupportTicket | null {
  if (!items.length) return null
  return (
    items.find((item) => item.staff_unread && item.status !== 'closed') ||
    items.find((item) => item.status === 'open' || item.status === 'in_progress') ||
    items.find((item) => item.staff_unread) ||
    items[0]
  )
}

export function pickNextActionableTicket(items: SupportTicket[], currentId?: number | null): SupportTicket | null {
  return (
    items.find(
      (item) =>
        item.id !== currentId &&
        (item.staff_unread || item.status === 'open' || item.status === 'in_progress'),
    ) || null
  )
}
