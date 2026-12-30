// Ported verbatim (copy unchanged) from ohlao-sub2api frontend/src/ui/public/docs.ts
// Pure TS content builder — no Vue dependency. Do not edit wording here; sync from Vue source.
import { SITE_DEFAULTS } from '@/config/brand'
import { introductionDocs, workspaceDocs, toolDocs, advancedDocs } from './docGuides'
export interface DocCode { label: string; code: string }
export interface DocDownload { label: string; href: string; filename?: string; meta?: string }
export interface DocSection {
  id: string
  title: string
  text: string[]
  byClient?: { desktop: string; cli: string }
  steps?: string[]
  table?: { headers: string[]; rows: string[][] }
  code?: DocCode[]
  downloads?: DocDownload[]
  links?: Array<{ label: string; to: string }>
  resources?: Array<{ label: string; href: string }>
}
export interface DocPage { id: string; category: string; title: string; description: string; sections: DocSection[] }
export function docSearchText(page: DocPage): string {
  return [page.title, page.description, ...page.sections.flatMap(s => [
    s.title, ...s.text, ...(s.byClient ? Object.values(s.byClient) : []), ...(s.steps || []), ...(s.table?.headers || []), ...(s.table?.rows.flat() || []),
    ...(s.downloads?.flatMap(d => [d.label, d.meta || '']) || []),
    ...(s.links?.map(l => l.label) || []),
  ])].join(' ').toLowerCase()
}
const model = 'YOUR_MODEL_ID'
const json = (value: unknown) => JSON.stringify(value, null, 2)
// Examples are generated from our gateway routes, not copied third-party prose.
export function buildDocs(base: string, options?: { isSubsite?: boolean; brandName?: string }): DocPage[] {
  const isSubsite = Boolean(options?.isSubsite)
  const brandName = (options?.brandName || '').trim() || SITE_DEFAULTS.brandName
  const curl = (path: string, body?: unknown, extra = '') => `curl ${body ? '-X POST ' : ''}"${base}${path}" \\\n  -H "Authorization: Bearer $SUB2API_API_KEY"${extra}${body ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '${json(body)}'` : ''}`
  const chat = { model, messages: [{ role: 'user', content: 'Hello!' }] }
  const response = { model, input: 'Hello!' }
  const code = (value: string, label = 'cURL'): DocCode[] => [{ label, code: value }]
  const section = (id: string, title: string, text: string[], examples?: DocCode[]): DocSection => ({ id, title, text, code: examples })
  const protocols = section('protocol', '先确认分组与协议', ['模型能否调用，取决于 API Key 绑定的分组、模型权限及上游能力。型号和价格从模型广场查看；示例中的 YOUR_MODEL_ID 需要替换成该密钥实际可用的模型 ID。'])
  return [
    ...introductionDocs(isSubsite),
    { id: 'quick-start', category: '开始使用', title: '第一次 API 调用', description: '准备密钥与模型，把第一次响应跑通。', sections: [
      { ...section('prepare', '01 / 准备密钥', ['登录控制台，进入 API 密钥创建一个专用于当前应用的密钥，选择所需平台及分组。余额、订阅和用量权限需要满足该分组的要求。', '把密钥保存在服务器环境变量 SUB2API_API_KEY 中，不要放在浏览器代码、截图或公开仓库里。']), links: [{ label: '创建 API 密钥', to: '/keys' }, { label: '查看模型与分组', to: '/catalog' }] },
      section('models', '02 / 确认可用模型', ['下面的地址来自本站 API 地址配置；若未配置，则使用当前站点。OpenAI 兼容 SDK 的 Base URL 以 /v1 结尾。'], code(curl('/v1/models'))),
      section('request', '03 / 发起请求', ['选用与你的分组匹配的模型，执行下面任一种示例。这里展示非流式 Chat Completions；Responses 和 Messages 有单独的页面。'], [
        { label: 'cURL', code: curl('/v1/chat/completions', chat) },
        { label: 'Python', code: `import os\nfrom openai import OpenAI\n\nclient = OpenAI(\n    api_key=os.environ["SUB2API_API_KEY"],\n    base_url=${JSON.stringify(base + '/v1')},\n)\nresponse = client.chat.completions.create(\n    model="${model}",\n    messages=[{"role": "user", "content": "Hello!"}],\n)\nprint(response.choices[0].message.content)` },
        { label: 'Node.js', code: `import OpenAI from "openai";\n\nconst client = new OpenAI({\n  apiKey: process.env.SUB2API_API_KEY,\n  baseURL: ${JSON.stringify(base + '/v1')},\n});\nconst response = await client.chat.completions.create({\n  model: "${model}",\n  messages: [{ role: "user", content: "Hello!" }],\n});\nconsole.log(response.choices[0].message.content);` }
      ]),
      { ...section('verify', '04 / 查看用量', ['请求完成后，在使用记录里按时间、密钥与模型核对 token、耗时和费用。收到错误时先按错误类型处理，不要连续重复提交。']), links: [{ label: '使用记录', to: '/usage' }, { label: '错误排查', to: '/docs/errors' }] }
    ] },
    { id: 'authentication', category: '开始使用', title: '地址与身份验证', description: '一把应用密钥，对应明确的分组与权限。', sections: [
      section('address', 'Base URL', [`OpenAI 兼容接口：${base}/v1。Claude Code 的 ANTHROPIC_BASE_URL 使用站点根地址 ${base}，不要再手动重复拼接 /v1。`]),
      section('headers', '请求头', ['OpenAI 兼容请求使用 Authorization: Bearer。Messages 兼容接口可使用 x-api-key。不要把后台登录令牌当成模型调用密钥。'], code(`Authorization: Bearer <YOUR_API_KEY>\nContent-Type: application/json`, 'HTTP')),
      section('protect', '密钥管理', ['不同项目使用不同密钥。发现泄露后在控制台停用或删除旧密钥，并更新应用配置。不要把密钥放进 URL 查询参数；它可能进入代理和浏览器历史日志。'])
    ] },
    { id: 'models', category: '开始使用', title: '模型、分组与计费', description: '区分模型 ID、路由分组和最终用量。', sections: [
      protocols, section('list', '查询模型', ['使用实际调用密钥查询可用模型。公开模型广场用于选型，不能替代当前密钥的权限检查。'], code(curl('/v1/models'))),
      section('billing', '价格与用量', ['同一模型在不同分组的倍率、额度和可用能力可能不同。价格以模型广场和控制台配置为准，实际扣费在使用记录中核对。', '输入、输出、缓存写入和缓存读取可能采用不同单价。不能只用总 token 乘输入价来推算整笔费用。']),
      section('fallback', '自动分组', ['启用自动分组时，只会在用户勾选的同平台分组内按倍率从低到高尝试；当前档位不可用才尝试下一档。后续请求优先再试原档，恢复后回到原档。切换前请核对可接受的倍率。'])
    ] },
    ...workspaceDocs(isSubsite),
    { id: 'chat-completions', category: '文本 API', title: 'Chat Completions', description: '使用 messages 列表构建对话。', sections: [protocols,
      section('request', '请求示例', ['POST /v1/chat/completions。messages 中按顺序放入上下文。服务不会仅凭上一次 HTTP 请求自动恢复对话。'], code(curl('/v1/chat/completions', chat))),
      section('result', '读取响应', ['非流式文本通常位于 choices[0].message.content；工具调用查看 message.tool_calls。finish_reason 用于判断完成原因。具体扩展字段由所选模型决定。'], code(json({ choices: [{ message: { role: 'assistant', content: 'Hello!' }, finish_reason: 'stop' }] }), '示例响应'))
    ] },
    { id: 'responses', category: '文本 API', title: 'Responses', description: '使用 input 提交文本与兼容的多模态输入。', sections: [protocols,
      section('request', '请求示例', ['POST /v1/responses。支持能力取决于所选平台和分组；不要把 Chat Completions 的 messages 原样当成 input 字符串。'], code(curl('/v1/responses', response))),
      section('output', '输出与事件', ['HTTP JSON 的 output 包含不同类型的输出项。SDK 可能提供 output_text 便捷属性；直接处理 HTTP 时按 output 项类型读取内容。开启 stream 后按事件类型消费，完成与失败都需要处理。'])
    ] },
    { id: 'messages', category: '文本 API', title: 'Messages', description: '面向 Anthropic 兼容模型的消息接口。', sections: [protocols,
      section('request', '请求示例', ['POST /v1/messages。提供 max_tokens 与 messages；system 指令使用顶层 system 字段。'], code(`curl "${base}/v1/messages" \\\n  -H "x-api-key: $SUB2API_API_KEY" \\\n  -H "anthropic-version: 2023-06-01" \\\n  -H "Content-Type: application/json" \\\n  -d '${json({ model, max_tokens: 256, messages: [{ role: 'user', content: 'Hello!' }] })}'`)),
      section('content', '内容块', ['响应 content 是内容块数组，不保证只有一个文本块。分别处理 text 与 tool_use；工具执行结果需要作为 tool_result 回传。usage 和 stop_reason 用于用量及完成原因记录。'])
    ] },
    { id: 'streaming', category: '文本 API', title: '流式输出', description: '边接收边显示，也处理断流与结束。', sections: [
      section('request', '开启 stream', ['在支持流式输出的文本接口中设置 stream: true。cURL 使用 -N 关闭输出缓冲。'], code(curl('/v1/chat/completions', { ...chat, stream: true }).replace('curl ', 'curl -N '))),
      section('events', '按协议解析', ['Chat Completions、Responses 与 Messages 的事件结构不同。按 SSE 事件边界累积数据，不能把一次网络分片当成完整 JSON。Chat Completions 的文本增量通常在 choices[0].delta.content。']),
      section('recovery', '连接中断', ['读到终止事件才结束当前流。中断后保留已经接收的内容并标明未完成；不要悄悄重新发起同一个生成请求。上游可能已处理并产生费用，应先核对使用记录，再由用户决定是否重新生成。'])
    ] },
    { id: 'tools', category: '文本 API', title: '工具调用', description: '模型提出工具调用，由你的应用执行。', sections: [
      section('declare', '声明工具', ['工具名与参数 schema 必须符合当前模型支持的格式。下面是 Chat Completions 的函数工具示例。'], code(curl('/v1/chat/completions', { ...chat, tools: [{ type: 'function', function: { name: 'get_weather', description: 'Get weather for a city', parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } } }] }))),
      section('execute', '执行与回传', ['收到 tool_calls 后先校验参数与权限，再执行工具。保留 assistant 的调用消息，并使用对应 tool_call_id 将结果作为 role: tool 消息加入下一次请求。模型本身不会替你的应用完成外部操作。']),
      section('safety', '失败与重试', ['对转账、写入和发送等有副作用的工具，使用幂等键并保存执行结果。未知结果先查询，不要直接重复执行；达到业务重试上限后返回明确错误。'])
    ] },
    ...advancedDocs(base),
    { id: 'image-generation', category: '图像与视频', title: '图像生成与编辑', description: '先选支持图像的分组，再选择同步或任务接口。', sections: [protocols,
      section('generate', '生成图像', ['POST /v1/images/generations。尺寸、质量、张数和输出格式受模型限制，不同分组可能不支持相同参数。'], code(curl('/v1/images/generations', { model, prompt: 'A quiet paper studio with soft daylight', n: 1 }))),
      section('edit', '编辑图像', ['POST /v1/images/edits。使用支持编辑的模型，按该模型要求提供图像文件与 prompt。不要把仅支持文生图的模型用于编辑。'], code(`curl "${base}/v1/images/edits" \\\n  -H "Authorization: Bearer $SUB2API_API_KEY" \\\n  -F "model=${model}" \\\n  -F "prompt=Change the background to a quiet studio" \\\n  -F "image=@input.png"`)),
      { ...section('tasks', '长任务与批量', ['异步接口为 /v1/images/generations/async 与 /v1/images/edits/async；提交后保存 task_id，再通过 /v1/images/tasks/{task_id} 查询。返回成功、失败或未知时分别处理，查询结果前不要重复提交任务。', '批量生图使用独立的批量接口与任务页面，具体限制和参数见控制台指引。']), links: [{ label: '批量生图指引', to: '/batch-image' }] }
    ] },
    { id: 'video-generation', category: '图像与视频', title: '视频生成与取回', description: '提交任务、查询进度、下载结果。', sections: [
      section('submit', '提交任务', ['当前视频入口需要支持视频的 Grok 路由或相应复合分组。不是所有文本分组都可调用。保存返回的 request_id；未知提交结果应先查询记录。'], code(curl('/v1/videos/generations', { model, prompt: 'A slow camera move through a sunlit studio' }))),
      section('poll', '查询进度', ['GET /v1/videos/{request_id}。按返回状态等待完成或处理失败。使用有上限的退避轮询，避免高频查询；429 时尊重 Retry-After。'], code(curl('/v1/videos/YOUR_REQUEST_ID'))),
      section('download', '获取内容', ['任务完成后访问 /v1/videos/{request_id}/content。仍需同一调用身份的授权。内容获取失败时重试查询或下载，不要重新提交生成。'], code(curl('/v1/videos/YOUR_REQUEST_ID/content') + ' --output result.mp4'))
    ] },
    { id: 'gemini', category: '模型接入', title: 'Gemini 原生接口', description: '通过 v1beta 路径使用支持的 Gemini 分组。', sections: [protocols,
      section('request', '生成内容', ['原生接口使用 /v1beta/models/{model}:generateContent。使用 Gemini 兼容分组；不要把 /v1 拼到这个路径前面。'], code(curl(`/v1beta/models/${model}:generateContent`, { contents: [{ role: 'user', parts: [{ text: 'Hello!' }] }] }))),
      section('result', '读取内容', ['从 candidates 中读取 content.parts；同时处理文本、其他内容块、结束原因及安全阻断。空候选项不等同网络失败，不应无条件重试。'])
    ] },
    ...toolDocs(base, isSubsite),
    { id: 'codex', category: '工具教程', title: 'Codex 接入', description: '直接在 Codex 中添加第三方网关，无需安装切换工具或手动编辑配置文件。', sections: [
      { ...section('connect', '准备 API 密钥', [
        '先用 ChatGPT 账号登录 Codex。为 Codex 创建一把本站 API 密钥，选择支持 Responses 的分组。在本机设置环境变量 `SUB2API_API_KEY`，值为这把密钥。重新启动 Codex，让它读取新变量。',
      ]), links: [{ label: '创建 API 密钥', to: '/keys' }, { label: '查看可用模型', to: '/catalog' }] },
      { ...section('gateway', '添加网关', []), byClient: {
        desktop: '桌面端打开「设置 → 模型提供商（Model providers）」，点击「添加网关（Add a gateway）」。如果入口在「设置 → 高级（Advanced）」，请在该页添加网关。',
        cli: '使用终端时，在 Codex CLI 会话中输入 `/config`，选择「Add a gateway」。',
      }, table: { headers: ['字段', '填写内容'], rows: [
        ['网关名称', isSubsite ? '自定义名称，便于区分提供商' : brandName],
        ['Base URL', `${base}/v1`],
        ['身份验证', 'API key'],
        ['环境变量', '`SUB2API_API_KEY`'],
      ] }, resources: [{ label: 'OpenAI 官方网关接入指南', href: 'https://learn.chatgpt.com/docs/enterprise/connect-to-a-gateway?gateway-auth=api-key' }] },
      { ...section('launch', '验证接入', []), steps: [
        '保存网关并新建会话。桌面端在模型选择器中选取该网关下的模型，CLI 可用 `/model` 选择。若 CLI 提示重启，先退出并重新打开 Codex。',
        '发送“只回复 OK”，等待完整回复。切换提供商后，旧会话可能仍使用原来的模型。',
        '打开本站「使用记录」，按时间和专用密钥核对模型、分组与费用。只看到模型列表还不能确认生成请求已走本站。',
      ], links: [{ label: '核对使用记录', to: '/usage' }] },
      section('check', '常见问题', [
        '找不到入口时，先检查 Codex 版本和工作区策略。若管理员限制了第三方提供商，请联系管理员确认。',
        '提示缺少密钥时，确认 Codex 进程能读取该变量。在终端临时设置的变量仅对该终端及其子进程生效，桌面端可能读不到。',
        '返回 404 时，核对 Base URL 只包含一段 `/v1`，无需追加 `/responses`。看不到目标模型时，检查密钥分组与模型权限。',
      ]),
      { ...section('config', isSubsite ? '手动配置（可选）' : '手动配置或使用助手（可选）', [
        '已通过网关向导接入的用户可跳过本节。手动配置时，将示例合并到 `~/.codex/config.toml`。如设置了 `CODEX_HOME`，请使用该目录下的 `config.toml`。',
        '将 `YOUR_MODEL_ID` 换成当前分组可用的 Responses 模型 ID。保留原有项目设置，将前两项放在首个表头之前，已有同名项请修改原值。`env_key` 使用上面的变量名，同一提供商不要同时设置 `requires_openai_auth = true`。',
      ], code(`model_provider = "sub2api"\nmodel = "${model}"\n\n[model_providers.sub2api]\nname = "Sub2API"\nbase_url = ${JSON.stringify(base + '/v1')}\nwire_api = "responses"\nenv_key = "SUB2API_API_KEY"`, 'TOML')),
        links: [{ label: '控制台连接指引', to: '/keys/connect' }, ...(isSubsite ? [] : [{ label: '用 OHLAO 助手配置多端', to: '/docs/ohlao-assistant' }])],
        resources: [{ label: 'Codex 官方配置说明', href: 'https://developers.openai.com/codex/config-reference/' }] },
    ] },
    { id: 'claude-code', category: '工具教程', title: 'Claude Code 接入', description: '配置根地址与应用密钥，选择 Messages 兼容分组。', sections: [protocols,
      { ...section('environment', '环境变量', isSubsite ? ['先配置当前终端的 SUB2API_API_KEY，再设置下列变量。ANTHROPIC_BASE_URL 不重复追加 /v1；模型须为分组支持的 Claude 模型或已启用 Messages 调度的模型。'] : ['先配置当前终端的 SUB2API_API_KEY，再设置下列变量（Windows / macOS 用户也可使用 OHLAO 助手一键写入 ~/.claude/settings.json 并支持一键无损切回官方账号）。ANTHROPIC_BASE_URL 不重复追加 /v1。'], [{ label: 'macOS / Linux', code: `export ANTHROPIC_BASE_URL=${JSON.stringify(base)}\nexport ANTHROPIC_AUTH_TOKEN="$SUB2API_API_KEY"\nexport ANTHROPIC_MODEL="${model}"\nclaude` }, { label: 'PowerShell', code: `$env:ANTHROPIC_BASE_URL = ${JSON.stringify(base)}\n$env:ANTHROPIC_AUTH_TOKEN = $env:SUB2API_API_KEY\n$env:ANTHROPIC_MODEL = "${model}"\nclaude` }]), resources: [{ label: 'Claude Code 网关配置说明', href: 'https://code.claude.com/docs/en/llm-gateway' }] },
      { ...section('gpt-slots', '在 Claude Code 中使用 GPT 模型（全槽位映射）', ['若你的密钥所在分组已开启服务端 OpenAI / Codex → Messages 调度，可直接将 Claude Code 的主模型与 4 个默认槽位（Opus / Sonnet / Haiku / SmallFast）同时指向目标 GPT 模型，避免子代理与摘要请求仍回落到默认 Claude 名称；也可配合本地 Magpie 做协议转换。'], [{ label: 'settings.json 槽位示例', code: json({ env: { ANTHROPIC_BASE_URL: base, ANTHROPIC_AUTH_TOKEN: '<YOUR_API_KEY>', ANTHROPIC_MODEL: 'gpt-5.4', ANTHROPIC_DEFAULT_OPUS_MODEL: 'gpt-5.4', ANTHROPIC_DEFAULT_SONNET_MODEL: 'gpt-5.4', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'gpt-5.4', ANTHROPIC_SMALL_FAST_MODEL: 'gpt-5.4' } }) }]), ...(isSubsite ? {} : { links: [{ label: '用 OHLAO 助手一键填全槽位', to: '/docs/ohlao-assistant#claude-gpt' }] }) },
      section('first-task', '首次任务与权限', ['从已配置变量的终端启动，先让它读取一个小文件并解释用途；成功后再尝试改动。工具权限和命令执行确认由 Claude Code 自己管理。', '有多个终端、IDE插件或桌面入口时，它们的环境变量不一定相同。更改地址后重新启动对应进程，核对当前使用的是本站入口。']),
      { ...section('verify', '核对调用', ['重启当前终端中的客户端以加载配置，进行一次简短请求。若账号有多套提供商配置，检查当前生效的地址和模型。不要在诊断截图中暴露令牌。']), links: [{ label: '控制台连接指引', to: '/keys/connect' }] }
    ] },
    { id: 'errors', category: '排查与恢复', title: '错误与安全重试', description: '区分明确失败、等待中和未知结果。', sections: [
      section('client', '400 / 401 / 403 / 404', ['400：检查参数、模型与协议。401：检查调用密钥是否正确、有效。403：检查分组权限、余额或订阅限制。404：检查地址与分组是否支持该接口。先修正原因，再重试。']),
      section('limits', '429 / 5xx', ['429 可能是速率、并发或额度限制。先读错误正文与 Retry-After；额度不足不能靠高频重试解决。临时 5xx 可使用次数受限的指数退避与随机抖动。', '对已返回部分内容或已提交的生成任务，先查询任务和使用记录。不要假设超时意味着未计费，也不要把重试变成重复生成。']),
      section('support', '保留排查信息', ['记录请求时间及其时区、request_id、接口路径、模型、分组和已脱敏的错误内容。禁止发送 API Key、登录令牌或完整敏感输入。', '有 task_id 或 request_id 的任务先继续查询。结果仍未知时保留记录并联系管理员核对，不要直接删除或重复发起。'])
    ] }
  ]
}
