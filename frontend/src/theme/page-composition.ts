/** Structural roles shared by the Pearl workspace and route-level layouts. */
export const pageFamilies = {
  Home: 'result', Setup: 'setup', NotFound: 'result', PublicDocs: 'document',
  PublicImage: 'document', PublicVideo: 'document',
  Login: 'auth', Register: 'auth', EmailVerify: 'auth', ForgotPassword: 'auth', ResetPassword: 'auth',
  OAuthCallback: 'result', LinuxDoOAuthCallback: 'auth', WeChatOAuthCallback: 'auth',
  WeChatPaymentOAuthCallback: 'result', DingTalkOAuthCallback: 'auth',
  'dingtalk-email-completion': 'auth', OIDCOAuthCallback: 'auth',
  LegalDocument: 'document', KeyUsage: 'lookup', ModelPlaza: 'catalogue',
  Dashboard: 'workbench', Connection: 'connection', MCP: 'connection', MCPOAuthAuthorize: 'auth', Keys: 'records', BatchImageGuide: 'records',
  Usage: 'analytics', Redeem: 'wallet', ActivityCenter: 'collection', DailyCheckin: 'workbench', Affiliate: 'analytics', CreativeStudio: 'embedded', Game: 'embedded', AffiliateRebates: 'records', UserAvailableChannels: 'records',
  SubsiteAdmin: 'workbench',
  SubsiteOverview: 'workbench',
  SubsiteSite: 'workbench',
  SubsiteChannels: 'workbench',
  SubsiteUsers: 'workbench',
  SubsiteFinance: 'workbench',
  SubsiteSupport: 'workbench',
  SubsiteApply: 'setup', UserTickets: 'records', UserTeam: 'records',
  Profile: 'profile', Subscriptions: 'collection', PurchaseSubscription: 'checkout', OrderList: 'orders',
  PaymentQRCode: 'checkout', PaymentResult: 'result', StripePayment: 'checkout',
  AirwallexPayment: 'checkout', StripePopup: 'result', CustomPage: 'embedded',
  AdminDashboard: 'analytics', AdminOps: 'operations', AdminAuditLogs: 'records',
  AdminUsers: 'records', AdminGroups: 'records', AdminChannels: 'records',
  AdminSubsites: 'records', AdminTickets: 'records', AdminTeams: 'records',
  AdminChannelMonitor: 'monitor', ChannelStatus: 'monitor', AdminSubscriptions: 'records',
  AdminAccounts: 'records', AdminAccountHealth: 'operations', AdminPlugins: 'collection',
  AdminAnnouncements: 'records', AdminProxies: 'records', AdminRedeem: 'records',
  AdminPromoCodes: 'records', AdminSettings: 'settings', AdminRiskControl: 'analytics',
  AdminPromptAudit: 'analytics', AdminUsage: 'analytics', AdminAffiliateInvites: 'records',
  AdminAffiliateRebates: 'records', AdminAffiliateTransfers: 'records',
  AdminPaymentDashboard: 'analytics', AdminOrders: 'orders', AdminPaymentPlans: 'orders'
} as const

export function pageFamilyFor(name: string): string {
  return pageFamilies[name as keyof typeof pageFamilies] || 'document'
}
