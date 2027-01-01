/**
 * Route table (Phase A — Batch 1 public routes + Batch 2 user read/light pages).
 * Unmigrated C-side routes and Admin routes remain on Vue 3 behind Go FrontendServer.
 */
import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, Outlet } from 'react-router'
import { ThemeRoot } from './ThemeRoot'
import { RequireAuth } from '@/components/RequireAuth'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { RouteProgressFallback } from '@/components/StateViews'
import { PearlAuthRouteShell } from '@/features/auth/PearlAuthLayout'
import { ConditionalWorkspaceRouteShell } from './PearlWorkspaceShell'

const ModelPlazaPage = lazy(() =>
  import('@/features/model-plaza/ModelPlazaPage').then((m) => ({ default: m.ModelPlazaPage })),
)
const KeyUsagePage = lazy(() =>
  import('@/features/key-usage/KeyUsagePage').then((m) => ({ default: m.KeyUsagePage })),
)
const LegalPage = lazy(() =>
  import('@/features/legal/LegalPage').then((m) => ({ default: m.LegalPage })),
)
const DocsPage = lazy(() =>
  import('@/features/docs/DocsPage').then((m) => ({ default: m.DocsPage })),
)
const AvailableChannelsPage = lazy(() =>
  import('@/features/available-channels/AvailableChannelsPage').then((m) => ({
    default: m.AvailableChannelsPage,
  })),
)
const SubscriptionsPage = lazy(() =>
  import('@/features/subscriptions/SubscriptionsPage').then((m) => ({
    default: m.SubscriptionsPage,
  })),
)
const OrdersPage = lazy(() =>
  import('@/features/orders/OrdersPage').then((m) => ({ default: m.OrdersPage })),
)
const UsagePage = lazy(() =>
  import('@/features/usage/UsagePage').then((m) => ({ default: m.UsagePage })),
)
const MonitorPage = lazy(() =>
  import('@/features/monitor/MonitorPage').then((m) => ({ default: m.MonitorPage })),
)
const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const KeysPage = lazy(() =>
  import('@/features/keys/KeysPage').then((m) => ({ default: m.KeysPage })),
)
const ConnectionPage = lazy(() =>
  import('@/features/connection/ConnectionPage').then((m) => ({ default: m.ConnectionPage })),
)
const ProfilePage = lazy(() =>
  import('@/features/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })),
)
const RedeemPage = lazy(() =>
  import('@/features/redeem/RedeemPage').then((m) => ({ default: m.RedeemPage })),
)
const AffiliatePage = lazy(() =>
  import('@/features/affiliate/AffiliatePage').then((m) => ({ default: m.AffiliatePage })),
)
const AffiliateRebatesPage = lazy(() =>
  import('@/features/affiliate/AffiliateRebatesPage').then((m) => ({
    default: m.AffiliateRebatesPage,
  })),
)
const ActivitiesPage = lazy(() =>
  import('@/features/activities/ActivitiesPage').then((m) => ({ default: m.ActivitiesPage })),
)
const DailyCheckinPage = lazy(() =>
  import('@/features/activities/ActivitiesPage').then((m) => ({ default: m.DailyCheckinPage })),
)
const GameCenterPage = lazy(() =>
  import('@/features/activities/ActivitiesPage').then((m) => ({ default: m.GameCenterPage })),
)
const TicketsPage = lazy(() =>
  import('@/features/tickets/TicketsPage').then((m) => ({ default: m.TicketsPage })),
)
const TeamWorkspacePage = lazy(() =>
  import('@/features/team/TeamWorkspacePage').then((m) => ({ default: m.TeamWorkspacePage })),
)
const McpPage = lazy(() =>
  import('@/features/mcp/McpPage').then((m) => ({ default: m.McpPage })),
)
const SubsiteApplyPage = lazy(() =>
  import('@/features/subsite-apply/SubsiteApplyPage').then((m) => ({
    default: m.SubsiteApplyPage,
  })),
)
const SubsiteOverviewPage = lazy(() =>
  import('@/features/subsite-admin/SubsiteOverviewPage').then((m) => ({
    default: m.SubsiteOverviewPage,
  })),
)
const SubsiteSitePage = lazy(() =>
  import('@/features/subsite-admin/SubsiteSitePage').then((m) => ({
    default: m.SubsiteSitePage,
  })),
)
const SubsiteChannelsPage = lazy(() =>
  import('@/features/subsite-admin/SubsiteChannelsPage').then((m) => ({
    default: m.SubsiteChannelsPage,
  })),
)
const SubsiteUsersPage = lazy(() =>
  import('@/features/subsite-admin/SubsiteUsersPage').then((m) => ({
    default: m.SubsiteUsersPage,
  })),
)
const SubsiteFinancePage = lazy(() =>
  import('@/features/subsite-admin/SubsiteFinancePage').then((m) => ({
    default: m.SubsiteFinancePage,
  })),
)
const SubsiteSupportPage = lazy(() =>
  import('@/features/subsite-admin/SubsiteSupportPage').then((m) => ({
    default: m.SubsiteSupportPage,
  })),
)
const BatchImagePage = lazy(() =>
  import('@/features/batch-image/BatchImagePage').then((m) => ({ default: m.BatchImagePage })),
)
const CustomAppPage = lazy(() =>
  import('@/features/custom-page/CustomAppPage').then((m) => ({ default: m.CustomAppPage })),
)
const MediaShowcasePage = lazy(() =>
  import('@/features/media-showcase/MediaShowcasePage').then((m) => ({
    default: m.MediaShowcasePage,
  })),
)
const StudioPage = lazy(() =>
  import('@/features/studio/StudioPage').then((m) => ({ default: m.StudioPage })),
)
const LoginPage = lazy(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
)
const RegisterPage = lazy(() =>
  import('@/features/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })),
)
const EmailVerifyPage = lazy(() =>
  import('@/features/auth/EmailVerifyPage').then((m) => ({ default: m.EmailVerifyPage })),
)
const ForgotPasswordPage = lazy(() =>
  import('@/features/auth/PasswordResetPages').then((m) => ({ default: m.ForgotPasswordPage })),
)
const ResetPasswordPage = lazy(() =>
  import('@/features/auth/PasswordResetPages').then((m) => ({ default: m.ResetPasswordPage })),
)
const ProviderOAuthCallbackPage = lazy(() =>
  import('@/features/auth/OAuthCallbacks').then((m) => ({ default: m.ProviderOAuthCallbackPage })),
)
const WechatPaymentCallbackPage = lazy(() =>
  import('@/features/auth/OAuthCallbacks').then((m) => ({ default: m.WechatPaymentCallbackPage })),
)
const DingTalkEmailCompletionPage = lazy(() =>
  import('@/features/auth/OAuthCallbacks').then((m) => ({
    default: m.DingTalkEmailCompletionPage,
  })),
)
const McpAuthorizePage = lazy(() =>
  import('@/features/auth/McpAuthorizePage').then((m) => ({ default: m.McpAuthorizePage })),
)
const PurchasePage = lazy(() =>
  import('@/features/payment/PurchasePage').then((m) => ({ default: m.PurchasePage })),
)
const PaymentQrCodePage = lazy(() =>
  import('@/features/payment/PaymentSubPages').then((m) => ({ default: m.PaymentQrCodePage })),
)
const PaymentResultPage = lazy(() =>
  import('@/features/payment/PaymentSubPages').then((m) => ({ default: m.PaymentResultPage })),
)
const StripePaymentPage = lazy(() =>
  import('@/features/payment/PaymentSubPages').then((m) => ({ default: m.StripePaymentPage })),
)
const AirwallexPaymentPage = lazy(() =>
  import('@/features/payment/PaymentSubPages').then((m) => ({ default: m.AirwallexPaymentPage })),
)
const StripePopupPage = lazy(() =>
  import('@/features/payment/PaymentSubPages').then((m) => ({ default: m.StripePopupPage })),
)
const HomePage = lazy(() =>
  import('@/features/home/HomePage').then((m) => ({ default: m.HomePage })),
)
const NotFoundPage = lazy(() =>
  import('@/features/not-found/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
)

function RootLayout() {
  return (
    <ThemeRoot>
      <Suspense fallback={<RouteProgressFallback />}>
        <Outlet />
      </Suspense>
    </ThemeRoot>
  )
}

function Page({ children, auth = false }: { children: React.ReactNode; auth?: boolean }) {
  return auth ? <RequireAuth>{children}</RequireAuth> : <>{children}</>
}

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: (
      <ThemeRoot>
        <RouteErrorFallback />
      </ThemeRoot>
    ),
    children: [
      // Batch 6: Home Portal (main site flagship + subsite themes)
      { path: '/', element: <Page><HomePage /></Page> },
      { path: '/home', element: <Page><HomePage /></Page> },
      // Batch 1: Public read-only pages
      { path: '/catalog', element: <Page><ModelPlazaPage /></Page> },
      { path: '/models', element: <Navigate to="/catalog" replace /> },
      { path: '/key-usage', element: <Page><KeyUsagePage /></Page> },
      { path: '/legal/:documentId', element: <Page><LegalPage /></Page> },
      { path: '/docs', element: <Page><DocsPage /></Page> },
      { path: '/docs/:slug', element: <Page><DocsPage /></Page> },
      { path: '/image', element: <Page><MediaShowcasePage kind="image" /></Page> },
      { path: '/video', element: <Page><MediaShowcasePage kind="video" /></Page> },
      // Persistent workspace shell keeps sidebar, header, and mobile UiBottomNav continuously mounted
      {
        element: <ConditionalWorkspaceRouteShell />,
        children: [
          { path: '/model-plaza', element: <Page><ModelPlazaPage /></Page> },
          { path: '/monitor', element: <Page><MonitorPage /></Page> },
          { path: '/monitor/cards', element: <Navigate to="/monitor?view=cards" replace /> },
          { path: '/available-channels', element: <Page auth><AvailableChannelsPage /></Page> },
          { path: '/subscriptions', element: <Page auth><SubscriptionsPage /></Page> },
          { path: '/orders', element: <Page auth><OrdersPage /></Page> },
          { path: '/usage', element: <Page auth><UsagePage /></Page> },
          { path: '/dashboard', element: <Page auth><DashboardPage /></Page> },
          { path: '/keys', element: <Page auth><KeysPage /></Page> },
          { path: '/keys/connect', element: <Page auth><ConnectionPage /></Page> },
          { path: '/profile', element: <Page auth><ProfilePage /></Page> },
          { path: '/redeem', element: <Page auth><RedeemPage /></Page> },
          { path: '/affiliate', element: <Page auth><AffiliatePage /></Page> },
          { path: '/affiliate/rebates', element: <Page auth><AffiliateRebatesPage /></Page> },
          { path: '/activities', element: <Page auth><ActivitiesPage /></Page> },
          { path: '/activities/checkin', element: <Page auth><DailyCheckinPage /></Page> },
          { path: '/activities/game', element: <Page auth><GameCenterPage /></Page> },
          { path: '/activities/haolema', element: <Page auth><GameCenterPage /></Page> },
          { path: '/tickets', element: <Page auth><TicketsPage /></Page> },
          { path: '/ip-whitelist', element: <Navigate to="/tickets?category=ip_whitelist" replace /> },
          { path: '/team', element: <Page auth><TeamWorkspacePage /></Page> },
          { path: '/settings/mcp', element: <Page auth><McpPage /></Page> },
          { path: '/subsite-apply', element: <Page auth><SubsiteApplyPage /></Page> },
          { path: '/subsite-admin', element: <Navigate to="/subsite-admin/overview" replace /> },
          { path: '/subsite-admin/overview', element: <Page auth><SubsiteOverviewPage /></Page> },
          { path: '/subsite-admin/site', element: <Page auth><SubsiteSitePage /></Page> },
          { path: '/subsite-admin/channels', element: <Page auth><SubsiteChannelsPage /></Page> },
          { path: '/subsite-admin/users', element: <Page auth><SubsiteUsersPage /></Page> },
          { path: '/subsite-admin/finance', element: <Page auth><SubsiteFinancePage /></Page> },
          { path: '/subsite-admin/support', element: <Page auth><SubsiteSupportPage /></Page> },
          { path: '/batch-image', element: <Page auth><BatchImagePage /></Page> },
          { path: '/docs/batch-image', element: <Page auth><BatchImagePage /></Page> },
          { path: '/custom/:id', element: <Page auth><CustomAppPage /></Page> },
          { path: '/studio', element: <Page auth><StudioPage /></Page> },
          { path: '/purchase', element: <Page auth><PurchasePage /></Page> },
          { path: '/payment/qrcode', element: <Page auth><PaymentQrCodePage /></Page> },
          { path: '/payment/stripe', element: <Page auth><StripePaymentPage /></Page> },
          { path: '/payment/airwallex', element: <Page auth><AirwallexPaymentPage /></Page> },
        ],
      },
      // Standalone payment result & popup routes (never wrap in workspace sidebar/header/mascot)
      { path: '/payment/result', element: <Page><PaymentResultPage /></Page> },
      { path: '/payment/stripe-popup', element: <Page><StripePopupPage /></Page> },
      // Batch 4: Auth & OAuth pages (persistent PearlAuthRouteShell keeps left video alive)
      {
        element: <PearlAuthRouteShell />,
        children: [
          { path: '/login', element: <Page><LoginPage /></Page> },
          { path: '/register', element: <Page><RegisterPage /></Page> },
          { path: '/email-verify', element: <Page><EmailVerifyPage /></Page> },
          { path: '/forgot-password', element: <Page><ForgotPasswordPage /></Page> },
          { path: '/reset-password', element: <Page><ResetPasswordPage /></Page> },
          { path: '/auth/callback', element: <Page><ProviderOAuthCallbackPage provider="generic" /></Page> },
          { path: '/auth/oauth/callback', element: <Page><ProviderOAuthCallbackPage provider="generic" /></Page> },
          { path: '/auth/linuxdo/callback', element: <Page><ProviderOAuthCallbackPage provider="linuxdo" /></Page> },
          { path: '/auth/wechat/callback', element: <Page><ProviderOAuthCallbackPage provider="wechat" /></Page> },
          { path: '/auth/wechat/payment/callback', element: <Page><WechatPaymentCallbackPage /></Page> },
          { path: '/auth/dingtalk/callback', element: <Page><ProviderOAuthCallbackPage provider="dingtalk" /></Page> },
          { path: '/auth/dingtalk/email-completion', element: <Page><DingTalkEmailCompletionPage /></Page> },
          { path: '/auth/oidc/callback', element: <Page><ProviderOAuthCallbackPage provider="oidc" /></Page> },
        ],
      },
      { path: '/oauth/mcp/authorize', element: <Page auth><McpAuthorizePage /></Page> },
      { path: '*', element: <Page><NotFoundPage /></Page> },
    ],
  },
])
