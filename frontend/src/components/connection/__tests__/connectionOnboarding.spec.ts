import { afterEach, describe, expect, it, vi } from 'vitest'
import { oneClickTerminalCommands, runConnectionSmokeTest } from '../connection'

describe('connection one-click setup & smoke test', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('generates valid PowerShell and Bash setup commands for claude & codex', () => {
    const claudeCmds = oneClickTerminalCommands('claude', 'https://api.example.test', 'claude-sonnet-4-5', 'sk-test-123')
    expect(claudeCmds.powershell).toContain('settings.json')
    expect(claudeCmds.powershell).toContain('ANTHROPIC_AUTH_TOKEN')
    expect(claudeCmds.bash).toContain('~/.claude/settings.json')
    expect(claudeCmds.bash).toContain('sk-test-123')

    const codexCmds = oneClickTerminalCommands('codex', 'https://api.example.test', 'gpt-5-codex', 'sk-test-456')
    expect(codexCmds.powershell).toContain('config.toml')
    expect(codexCmds.bash).toContain('~/.codex/auth.json')
    expect(codexCmds.bash).toContain('sk-test-456')
  })

  it('runs smoke test and translates 429 api_key concurrency limit to human hint', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => '{"id":"msg_1"}'
      })
    )
    const okRes = await runConnectionSmokeTest('https://api.example.test', 'sk-1', 'claude-sonnet-4-5', 'anthropic', new AbortController().signal)
    expect(okRes.ok).toBe(true)
    expect(okRes.status).toBe(200)

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () => '{"error":{"message":"Concurrency limit exceeded for api_key"}}'
      })
    )
    const failRes = await runConnectionSmokeTest('https://api.example.test', 'sk-1', 'gpt-5', 'openai', new AbortController().signal)
    expect(failRes.ok).toBe(false)
    expect(failRes.status).toBe(429)
    expect(failRes.hintZh).toContain('并发已达上限')
  })
})
