import type { ApiKey } from '../contracts/keys'

export interface ConnectionFile {
  path: string
  content: string
  secret?: boolean
}
export type ConnectionClient = 'codex' | 'claude' | 'api'
export interface CatalogResult {
  listed: boolean
  count: number
  checkedAt: number
}
export interface ConnectionSmokeResult {
  ok: boolean
  status: number
  latencyMs: number
  hintZh: string
  hintEn: string
  detail: string
}

export function usableKey(key: ApiKey, groupId: number, now = Date.now()): boolean {
  return (
    key.group_id === groupId &&
    key.status === 'active' &&
    Boolean(key.key) &&
    (!key.expires_at || Date.parse(key.expires_at) > now) &&
    (!key.quota || key.quota_used < key.quota)
  )
}

export function connectionBase(configured: string, origin: string): string {
  const url = new URL(configured.trim() || origin)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('invalid_endpoint')
  }
  return url.href.replace(/\/+$/, '').replace(/\/v1(?:beta)?$/, '')
}

export function connectionFiles(
  client: ConnectionClient,
  base: string,
  model: string,
  key: string,
): ConnectionFile[] {
  if (client === 'codex') {
    return [
      {
        path: '~/.codex/config.toml',
        content: `model_provider = "sub2api"\nmodel = ${JSON.stringify(model)}\n\n[model_providers.sub2api]\nname = "Sub2API"\nbase_url = ${JSON.stringify(`${base}/v1`)}\nwire_api = "responses"\nrequires_openai_auth = true\n`,
      },
      { path: '~/.codex/auth.json', content: JSON.stringify({ OPENAI_API_KEY: key }, null, 2), secret: true },
    ]
  }
  if (client === 'claude') {
    return [
      {
        path: '~/.claude/settings.json',
        content: JSON.stringify(
          { env: { ANTHROPIC_BASE_URL: base, ANTHROPIC_AUTH_TOKEN: key, ANTHROPIC_MODEL: model } },
          null,
          2,
        ),
        secret: true,
      },
    ]
  }
  return [
    {
      path: 'connection.json',
      content: JSON.stringify({ base_url: `${base}/v1`, model, api_key: key }, null, 2),
      secret: true,
    },
  ]
}

export function oneClickTerminalCommands(
  client: ConnectionClient,
  base: string,
  model: string,
  key: string,
): { powershell: string; bash: string } {
  if (client === 'claude') {
    const jsonPayload = JSON.stringify(
      { env: { ANTHROPIC_BASE_URL: base, ANTHROPIC_AUTH_TOKEN: key, ANTHROPIC_MODEL: model } },
      null,
      2,
    )
    return {
      powershell: `$dir = Join-Path $HOME '.claude'; New-Item -ItemType Directory -Force $dir | Out-Null; [IO.File]::WriteAllText((Join-Path $dir 'settings.json'), @'\n${jsonPayload}\n'@, (New-Object Text.UTF8Encoding $false))`,
      bash: `mkdir -p ~/.claude && cat > ~/.claude/settings.json <<'EOF'\n${jsonPayload}\nEOF`,
    }
  }
  if (client === 'codex') {
    const configToml = `model_provider = "sub2api"\nmodel = ${JSON.stringify(model)}\n\n[model_providers.sub2api]\nname = "Sub2API"\nbase_url = ${JSON.stringify(`${base}/v1`)}\nwire_api = "responses"\nrequires_openai_auth = true`
    const authJson = JSON.stringify({ OPENAI_API_KEY: key }, null, 2)
    return {
      powershell: `$dir = Join-Path $HOME '.codex'; New-Item -ItemType Directory -Force $dir | Out-Null; [IO.File]::WriteAllText((Join-Path $dir 'config.toml'), @'\n${configToml}\n'@, (New-Object Text.UTF8Encoding $false)); [IO.File]::WriteAllText((Join-Path $dir 'auth.json'), @'\n${authJson}\n'@, (New-Object Text.UTF8Encoding $false))`,
      bash: `mkdir -p ~/.codex && cat > ~/.codex/config.toml <<'EOF'\n${configToml}\nEOF\ncat > ~/.codex/auth.json <<'EOF'\n${authJson}\nEOF`,
    }
  }
  const chatBody = JSON.stringify({ model, messages: [{ role: 'user', content: 'hi' }], max_tokens: 16 })
  return {
    powershell: `Invoke-RestMethod -Method Post -Uri ${JSON.stringify(`${base}/v1/chat/completions`)} -Headers @{ Authorization = ${JSON.stringify(`Bearer ${key}`)}; 'Content-Type' = 'application/json' } -Body '${chatBody.replace(/'/g, "''")}'`,
    bash: `curl -sS ${JSON.stringify(`${base}/v1/chat/completions`)} -H "Authorization: Bearer ${key}" -H "Content-Type: application/json" -d '${chatBody}'`,
  }
}

function translateSmokeFailure(status: number, rawDetail: string): { hintZh: string; hintEn: string } {
  const lower = rawDetail.toLowerCase()
  if (status === 429 && lower.includes('api_key')) {
    return { hintZh: '该 Key 并发已达上限，请在 API Key 页面调高并发限制或稍后重试。', hintEn: 'Per-key concurrency limit reached.' }
  }
  if (status === 429) {
    return { hintZh: '当前渠道并发已满或触发上游限速，建议稍等重试或开启自动备用分组。', hintEn: 'Rate limit or concurrency limit reached.' }
  }
  if (status === 401 || status === 403) {
    return { hintZh: '密钥无效、已停用、IP 未放行或账户余额不足。', hintEn: 'Unauthorized, IP blocked, or insufficient quota.' }
  }
  if (status === 400 || status === 404) {
    return { hintZh: '当前模型名称可能不被所选分组支持，请核对模型选择器或模型广场。', hintEn: 'Model or endpoint unsupported for this group.' }
  }
  return { hintZh: `网关返回状态 ${status}，请稍后再试或在异常日志查看详情。`, hintEn: `Gateway returned HTTP ${status}.` }
}

export const connectionDomain = {
  async checkModelCatalog(base: string, key: string, model: string, signal?: AbortSignal): Promise<CatalogResult> {
    const response = await fetch(`${base}/v1/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
    })
    if (!response.ok) throw new Error(`http_${response.status}`)
    const payload = (await response.json()) as { data?: Array<{ id?: string }> }
    if (!Array.isArray(payload?.data)) throw new Error('invalid_catalog')
    return {
      listed: payload.data.some((item) => item?.id === model),
      count: payload.data.length,
      checkedAt: Date.now(),
    }
  },
  async runSmokeTest(
    base: string,
    key: string,
    model: string,
    platform: string | undefined,
    signal?: AbortSignal,
  ): Promise<ConnectionSmokeResult> {
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const isAnthropic = (platform || '').toLowerCase() === 'anthropic'
    const url = isAnthropic ? `${base}/v1/messages` : `${base}/v1/chat/completions`
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' }
    if (isAnthropic) {
      headers['x-api-key'] = key
      headers['anthropic-version'] = '2023-06-01'
    } else {
      headers.Authorization = `Bearer ${key}`
    }
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, max_tokens: 16, stream: false, messages: [{ role: 'user', content: 'Reply OK' }] }),
      signal,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
    })
    const latencyMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt))
    const text = await response.text().catch(() => '')
    if (!response.ok) {
      let parsedMsg = text
      try {
        const obj = JSON.parse(text) as { error?: { message?: string }; message?: string }
        parsedMsg = obj?.error?.message || obj?.message || text
      } catch {
        // keep snippet
      }
      const hint = translateSmokeFailure(response.status, parsedMsg)
      return { ok: false, status: response.status, latencyMs, hintZh: hint.hintZh, hintEn: hint.hintEn, detail: parsedMsg.slice(0, 240) }
    }
    return { ok: true, status: response.status, latencyMs, hintZh: '真实对话测试通过！可直接复制到您的客户端使用。', hintEn: 'Live inference smoke test succeeded!', detail: 'OK' }
  },
}
