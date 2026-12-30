import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeRoot } from '@/app/ThemeRoot'
import { LoginPage } from '@/features/auth/LoginPage'
import { RegisterPage } from '@/features/auth/RegisterPage'
import { ForgotPasswordPage, ResetPasswordPage } from '@/features/auth/PasswordResetPages'
import { McpAuthorizePage } from '@/features/auth/McpAuthorizePage'
import { authDomain } from '@/api/domains/auth'
import { mcpDomain } from '@/api/domains/mcp'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { setLocale } from '@/i18n'

function renderPage(initialEntry: string, element: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ThemeRoot>{element}</ThemeRoot>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Batch 4 auth & OAuth pages 1:1 parity', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    setLocale('zh')
    useAppStore.setState({
      siteName: 'OHLAO AI',
      publicSettingsLoaded: true,
      publicSettings: {
        site_name: 'OHLAO AI',
        registration_enabled: true,
        password_reset_enabled: true,
        github_oauth_enabled: true,
        linuxdo_oauth_enabled: true,
      },
    })
    useAuthStore.setState({ isAuthenticated: false, isAdmin: false, user: null })
    vi.restoreAllMocks()
  })

  it('LoginPage renders Pearl split auth layout, inputs, and OAuth buttons', async () => {
    vi.spyOn(authDomain, 'getPublicSettings').mockResolvedValueOnce(useAppStore.getState().publicSettings)
    renderPage('/login', <LoginPage />)
    expect(screen.getByLabelText(/邮箱/)).toBeInTheDocument()
    expect(screen.getByText('GitHub')).toBeInTheDocument()
    expect(screen.getByText('LinuxDo')).toBeInTheDocument()
  })

  it('RegisterPage renders registration form and validates password mismatch', async () => {
    vi.spyOn(authDomain, 'getPublicSettings').mockResolvedValueOnce(useAppStore.getState().publicSettings)
    renderPage('/register', <RegisterPage />)
    fireEvent.change(screen.getByLabelText(/邮箱/), { target: { value: 'new@ohlao.ai' } })
    fireEvent.change(screen.getByLabelText(/^密码/), { target: { value: 'secret123' } })
    fireEvent.change(screen.getByLabelText(/确认密码/), { target: { value: 'different' } })
    fireEvent.submit(screen.getByLabelText(/邮箱/).closest('form')!)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('ForgotPasswordPage & ResetPasswordPage render recovery flows', () => {
    renderPage('/forgot-password', <ForgotPasswordPage />)
    expect(screen.getByLabelText(/邮箱/)).toBeInTheDocument()

    renderPage('/reset-password?email=u@ohlao.ai&token=abc', <ResetPasswordPage />)
    expect(screen.getByDisplayValue('u@ohlao.ai')).toBeInTheDocument()
  })

  it('McpAuthorizePage previews consent details for valid OAuth query', async () => {
    vi.spyOn(mcpDomain, 'previewAuthorization').mockResolvedValueOnce({
      client_id: 'cli-1',
      client_name: 'Claude Desktop',
      redirect_uri: 'http://127.0.0.1:9999/cb',
      resource: 'https://ohlaoai.com/mcp',
      scope: 'mcp',
    })
    renderPage(
      '/oauth/mcp/authorize?response_type=code&client_id=cli-1&redirect_uri=http%3A%2F%2F127.0.0.1%3A9999%2Fcb&code_challenge=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&code_challenge_method=S256&resource=https%3A%2F%2Fohlaoai.com%2Fmcp',
      <McpAuthorizePage />,
    )
    expect(await screen.findByTestId('client-name')).toHaveTextContent('Claude Desktop')
  })
})
