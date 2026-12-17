import type { DocPage, DocSection } from './docs'

const link = (label: string, id: string) => ({ label, to: '/docs?page=' + id })
const section = (id: string, title: string, text: string[], extra: Partial<DocSection> = {}): DocSection => ({ id, title, text, ...extra })
const table = (headers: string[], rows: string[][]) => ({ headers, rows })
const verify = section('verify', '验证是否真正接入', [
  '新建会话，发送“只回复 OK”，等待完整回答。然后打开本站使用记录，按当前时间和这把密钥核对模型、分组及消费。',
  '“保存成功”或“模型列表加载成功”不等于生成接口已经可用。先验证一次普通文本，再逐项开启图片、工具、联网或长上下文能力。',
], { links: [{ label: '核对使用记录', to: '/usage' }, link('排查失败原因', 'errors')] })

export function introductionDocs(isSubsite = false): DocPage[] {
  const goalRows: string[][] = [
    ['第一次使用', '注册与找回密码 → API 密钥管理 → 第一次 API 调用'],
    ...(isSubsite ? [] : [['一键配置 8 大开发工具（Win / Mac）', '下载 OHLAO 助手 ZIP → 粘贴 API Key → 选择工具一键写入']]),
    ['在现成工具里使用', 'Agent 与全端配置指南 → 对应客户端教程 → 使用记录'],
    ['开发自己的应用', '地址与身份验证 → 对应协议 → 流式输出 / 工具调用 → 错误与安全重试'],
    ['核对余额或优惠', '钱包、订阅与冻结金额 → 使用记录与缓存 → 会员等级与折扣'],
    ['关联外部账号或游戏', '积分与外部绑定 → 个人中心 → 站内活动'],
  ]
  const goalLinks = isSubsite
    ? [link('快速开始', 'quick-start'), link('Agent 与全端配置', 'agent-setup'), link('工具教程', 'client-tools'), link('账号与找回', 'account')]
    : [link('OHLAO 助手下载', 'ohlao-assistant'), link('Agent 与全端配置', 'agent-setup'), link('快速开始', 'quick-start'), link('工具教程', 'client-tools'), link('账号与找回', 'account')]
  return [{ id: 'introduction', category: '开始使用', title: '文档导览', description: '从控制台操作到工具接入，再到应用开发。', sections: [
    section('overview', '本站提供什么', [
      '本站为模型调用提供应用密钥、分组路由、用量记录和账户管理。你可以在支持自定义 API 的客户端中接入，也可以从自己的服务端直接调用。',
      '先选择平台、分组和模型，再使用匹配的协议。一个平台有多个分组，不代表每组的价格、额度或功能都相同；支持文本也不代表同时支持生图、视频、语音或所有原厂 API。',
    ]),
    section('path', '按你的目标开始', [], { table: table(['你的目标', '阅读顺序'], goalRows), links: goalLinks }),
    section('before', '示例中的占位符', [
      'YOUR_MODEL_ID：替换为当前 API Key 实际可用的完整模型 ID，保留大小写、连字符和版本后缀。不要填厂商名、中文展示名或“自动”。',
      'SUB2API_API_KEY：示例使用的环境变量名，值是你在本站创建的应用密钥。它不是登录密码、邮箱验证码或浏览器登录令牌。',
      '文档中的地址跟随本站配置。工具的地址框有的需要根地址，有的需要 /v1，少数需要完整接口路径；按各篇对照填写，不要机械拼接。',
    ]),
    section('limits', '怎样判断功能可用', [
      '以模型广场、当前分组说明、密钥权限和实际响应为准。文档示例介绍调用方法，不保证每个模型都支持示例中的全部参数，也不代表固定售价或永久额度。',
      '没有技术基础时，可先看聊天客户端教程；需要编程助手时，优先看 Codex、Claude Code 或 Cline。网站账户、第三方工具账户和模型 API 计费分别管理。',
    ], { links: [{ label: '模型广场', to: '/model-plaza' }, { label: '连接指引', to: '/keys/connect' }] }),
  ] }]
}

export function workspaceDocs(): DocPage[] {
  return [
    { id: 'concepts', category: '站内操作', title: 'Token、协议与常用术语', description: '看懂模型、密钥、分组、用量和速度指标。', sections: [
      section('terms', '接入时会遇到的词', [], { table: table(['术语', '含义与注意点'], [
        ['API Key', '应用调用凭据；关联本站用户及选定分组，与网页登录会话不同。'],
        ['Base URL', 'API 地址前缀。SDK 会在它后面添加接口路径，重复 /v1 会导致错误。'],
        ['模型 ID', '实际发送的 model 字段。模型展示名与可调用 ID 可能不同。'],
        ['平台 / 分组', '平台区分协议及模型生态，分组决定路由、倍率和权限。'],
        ['Token', '模型处理的计量单位，不等于汉字数或字符数；不同模型的分词方式不同。'],
        ['上下文窗口', '本次输入、历史消息及模型输出等需要占用的上下文空间。'],
        ['RPM / TPM / 并发', '每分钟请求、每分钟 Token、同时处理的请求数；三者不是同一个限制。'],
        ['流式 / SSE', '服务器逐段发送结果；需要读取结束事件，HTTP 已连接不等于生成已完成。'],
      ]) }),
      section('context', '历史消息也会成为输入', [
        '普通对话请求需要携带本轮所需上下文。聊天越长、附件越大、工具输出越多，输入用量通常越高。',
        '客户端自动摘要、标题生成、工具循环和重试可能额外发起请求。一次点击不一定对应一条使用记录。按密钥区分不同工具，更容易追踪来源。',
      ]),
      section('units', '数量和金额的显示', [
        'K、M、B 分别表示千、百万、十亿，是紧凑显示单位；明细中的完整数量用于核对。金额显示使用美元符号 $，不要把 Token 数量当成美元。',
        '第三方客户端的本地估算价可能未包含本站分组倍率、缓存价格或会员折扣。本站已结算记录才是核对本站扣费的依据。',
      ], { links: [link('计费与分组', 'models'), link('用量指标解释', 'usage-records')] }),
    ] },
    { id: 'account', category: '站内操作', title: '注册、登录与找回密码', description: '建立网站账户，处理验证码、密码和第三方登录。', sections: [
      section('register', '注册账户', [], { steps: [
        '进入注册页，使用你本人可接收邮件的邮箱，设置密码；按页面要求完成验证码、邀请信息和协议确认。',
        '若启用了邮箱验证，在有效期内输入邮件中的验证码。收不到时检查垃圾邮件及邮箱拼写，等发送间隔结束后再重发。',
        '完成注册后进入控制台。未开放注册或需要邀请码时，以页面提示为准，不要反复提交。',
      ], links: [{ label: '注册', to: '/register' }, { label: '登录', to: '/login' }] }),
      section('password', '忘记密码', [], { steps: [
        '在登录页点“忘记密码”，填写注册邮箱。',
        '打开最近一封重置邮件，按页面提示设置新密码。链接过期时重新申请，不要继续使用旧邮件。',
        '回到登录页用新密码登录。重置链接和验证码只能由本人使用，不要转发给他人。',
      ], links: [{ label: '找回密码', to: '/forgot-password' }] }),
      section('identity', '第三方登录与关联', [
        '使用登录页实际开放的第三方入口，并完成其授权及补全邮箱流程。相同昵称不能证明是同一个网站账户。',
        '外部账号关联在登录后的个人中心完成，用于共享积分身份；不是用邀请码找回网站密码，也不会把两个已有网站账户自动合并。',
      ], { links: [link('积分与外部账号绑定', 'points-guide')] }),
      section('recovery', '登录失败时', [
        '先检查邮箱、密码、验证码和设备时间；开启了双重验证时需填写有效动态验证码。遇到限流等待后再试。',
        '页面明确提示账户禁用、验证失败或服务异常时，保留脱敏提示联系管理员。不要把网页登录问题当成模型 API 密钥错误处理。',
      ]),
    ] },
    { id: 'api-keys', category: '站内操作', title: 'API 密钥管理', description: '按应用分开建密钥，控制权限并核对使用来源。', sections: [
      section('create', '创建一把应用密钥', [], { steps: [
        '打开 API 密钥，点创建，使用易识别的名称，例如“笔记本-Cline”或“工作流-摘要”。',
        '选择平台和分组，阅读倍率、模型权限和订阅条件；按页面提供的选项设置额度、有效期及访问限制。',
        '保存并安全复制密钥。把它填到客户端的 API Key 字段，不要填进模型名称或 URL。',
        '先做一次最小文本请求，在使用记录中确认这把密钥对应的消费，再扩大使用范围。',
      ], links: [{ label: '管理密钥', to: '/keys' }] }),
      section('change', '切换分组与自动分组', [
        '通过密钥的分组入口先选平台，再选具体分组；切换后核对模型与协议。旧客户端若缓存了模型列表，需要刷新或重新选择模型。',
        '自动分组只使用你勾选的同平台分组，按倍率从低到高尝试。不可用时才尝试下一档，后续请求仍优先原档。请只勾选你接受其价格和能力的分组。',
      ], { links: [link('分组与计费', 'models')] }),
      section('rotate', '更换或泄露处理', [], { steps: [
        '发现泄露时立即停用泄露密钥，检查其近期使用记录。',
        '为应用创建新密钥并更新服务端凭据；重启或重新加载需要读取环境变量的进程。',
        '确认新密钥能正常调用，删除应用、脚本和日志中残留的旧值。不要把真实密钥提交到 Git。',
      ] }),
      section('budget', '有余额却仍不能调用', [
        '依次检查密钥是否启用、过期或到达自身额度，再检查分组权限、订阅有效期、并发和速率限制。账户有余额并不能覆盖这些独立限制。',
        '密钥总额度与余额不同：额度是这把密钥的使用边界，不是额外充值赠送的金额。',
      ]),
    ] },
    { id: 'wallet', category: '站内操作', title: '钱包、订阅与冻结金额', description: '区分支付、余额、套餐额度和等待结算的金额。', sections: [
      section('balances', '四类金额分别代表什么', [], { table: table(['项目', '核对位置与含义'], [
        ['账户余额', '本站账户的可用资金信息；结合冻结金额与实际扣费核对。'],
        ['订阅额度', '套餐授予指定分组及周期内的使用权益，不等于所有分组通用余额。'],
        ['冻结金额', '进行中的任务预留额度，防止同一余额被并发重复使用；不是一笔新的最终消费。'],
        ['累计实际消费', '已结算的使用金额，用于消费统计和会员等级；充值金额不直接等于消费。'],
      ]) }),
      section('topup', '充值与订阅购买', [], { steps: [
        '进入充值 / 订阅，选定充值金额或套餐，核对币种、实际支付金额和适用分组。',
        '使用页面开放的支付方式完成付款，保存订单号。',
        '返回订单页查看最终状态，再核对余额或订阅权益。支付页面跳回、二维码关闭或浏览器提示成功，都不能替代订单入账结果。',
        '已付款但未到账时先刷新原订单，并提供订单号联系管理员核对；不要因为页面超时连续创建和支付多个订单。',
      ], links: [{ label: '充值 / 订阅', to: '/purchase' }, { label: '订单记录', to: '/orders' }, { label: '我的订阅', to: '/subscriptions' }] }),
      section('redeem', '兑换码', [
        '进入兑换码页面，粘贴完整代码并提交。兑换成功后核对对应余额或权益；错误时根据“已使用、无效、过期”等提示处理。',
        '网络中断导致结果不确定时，先刷新账户核对，不要据此认定兑换码没有被使用。',
      ], { links: [{ label: '兑换码', to: '/redeem' }] }),
      section('frozen', '冻结金额什么时候变化', [
        '需要预留额度的任务在受理后冻结，结算时按最终结果扣费并处理剩余预留；可退款的失败按任务规则释放。冻结和最终扣款不能叠加当作两笔消费。',
        '客户端超时、关闭网页或取消轮询，不代表服务器已经终止任务。请到对应任务页查看结果；长期未结束时带任务 ID 联系管理员核对，不要重复生成来“解冻”。',
      ]),
      section('subscriptions', '套餐可用范围', [
        '购买前看清适用分组、有效期、周期额度和限制。套餐到期、周期额度用完、密钥选错分组都会影响调用。',
        '不要默认套餐会自动续期，也不要默认额度用完一定改扣余额；按当前套餐与分组的实际配置使用。',
      ]),
    ] },
    { id: 'usage-records', category: '站内操作', title: '使用记录与缓存率', description: '从一条请求核对模型、Token、速度和实际费用。', sections: [
      section('find', '查找一条请求', [], { steps: [
        '打开使用记录，选择请求所在的日期范围，注意页面使用的时区。',
        '按密钥、模型及分组缩小范围，需要时在列设置里显示更多字段。',
        '展开 Token、费用或响应表现详情，核对完整数值、倍率、请求标识和实际扣费。',
        '查询不到时扩大日期范围并清除筛选，确认登录的是发起请求的账户。未找到记录不能单独证明请求未执行。',
      ], links: [{ label: '打开使用记录', to: '/usage' }] }),
      section('metrics', '关键字段', [], { table: table(['字段', '怎样理解'], [
        ['输入 / 输出', '本站标准化后的未缓存输入与输出数量，缓存独立展示。'],
        ['缓存创建 / 读取', '创建缓存和复用缓存是两种用量，价格也可能不同。'],
        ['首字耗时', '等待首段输出的记录指标；并非完整生成时间，也不能直接当作纯上游计算耗时。'],
        ['总耗时 / TPS', '总耗时包含请求处理过程；TPS是页面按已记录字段计算的输出速度，缺失时不应当作真实0。'],
        ['实际扣费 / 倍率', '最终使用金额与生效倍率；会员折扣已包含在生效倍率中时，不要再乘一次。'],
        ['数据快照时间', '当前统计数据的时间点；选择历史范围时，不代表正在生成逐秒实时数据。'],
      ]) }),
      section('cache', '缓存率怎么算', [
        '缓存读取 ÷（未缓存输入 + 缓存创建 + 缓存读取）× 100%。例如未缓存输入 1,000、创建 500、读取 3,500，缓存率为 70%。',
        '范围汇总按总 Token 加权，不能把每条请求的百分比简单取平均。分母为0或关键字段缺失时显示“—”。不同厂商原始 usage 字段口径不同，核对本站明细时使用标准化字段。',
        '缓存命中由模型、上下文前缀及上游策略共同决定。重复发送相似问题不保证命中，客户端的“缓存开关”也不代表本站会产生缓存折扣。',
      ]),
      section('cost', '为什么费用与预期不同', [
        '分别看输入、输出、缓存、图像或其他计费项，再核对实际分组和倍率。工具循环、标题生成、失败后重新生成都可能形成额外请求。',
        '客户端显示的本地价格只是其自身估算。核对本站余额时以本站实际扣费为准；不要拿管理员上游成本当成客户售价。',
      ]),
    ] },
    { id: 'membership', category: '站内操作', title: '会员等级与消费折扣', description: '查看成长进度，理解本次请求采用的优惠。', sections: [
      section('level', '等级按什么计算', [
        '个人中心展示当前会员、累计实际消费、下一档门槛和剩余差额。会员依据长期保存的美元实际消费汇总计算，不按充值金额或游戏积分直接升级。',
        '等级名称、门槛及消费折扣由管理员配置；以个人中心当时显示的六档规则为准。历史覆盖范围不完整时会提示统计起点，不能把未保存的历史自动算作0消费。',
      ], { links: [{ label: '个人中心', to: '/profile' }] }),
      section('discount', '折扣如何进入扣费', [
        '折扣 1.00 表示原价，0.90 表示按适用金额的90%计算。系统默认各档均为1.00；升级徽章不意味着一定立刻降价，须看管理员配置的实际折扣。',
        '请求受理时采用当时的等级和折扣；异步任务沿用其受理时的快照。后续修改规则不重算历史账单。',
        '使用记录若标明“会员折扣（已含在倍率内）”，说明该优惠已计入当前倍率，不要手工重复折扣。',
      ]),
      section('separate', '会员、订阅和积分的区别', [
        '会员是按消费累计的等级与优惠；订阅是购买的期限和分组使用权益；积分来自每日签到等站内活动账本。三者不自动互换，也不把积分数量当作美元。',
        '对等级或折扣有疑问时，保留查询时间和相关使用记录联系管理员；无需提供 API Key。',
      ]),
    ] },
    { id: 'points-guide', category: '站内操作', title: '积分与外部账号绑定', description: '在个人中心开通积分账户、每日签到，并通过一次性绑定码关联外部身份。', sections: [
      section('open', '开通与签到', [
        '在个人中心打开“积分与账号关联”。尚未开通时点“开通积分”；已开通可查看可用积分、签到及积分明细。',
        '签到按服务器约定自然日去重，奖励及是否开放以页面显示为准。遇到网络错误先点“刷新核对”，再决定是否重试，同一天不应重复领取。',
      ], { links: [{ label: '打开个人中心', to: '/profile' }] }),
      section('bind', '把外部身份关联到本站', [], { steps: [
        '登录你希望使用积分的本站账户，在个人中心点“生成绑定码”。',
        '复制完整的“/绑定账号 CODE”指令，私聊发送给可信的外部积分机器人。不要在群聊、截图或工单里公开绑定码。',
        '绑定码 10 分钟有效且只能使用一次；生成新码后旧码失效。机器人按实际私聊发送者身份确认归属，不接受代绑他人账号。',
        '收到结果后回到个人中心，点“已发送，刷新关联结果”，确认显示的外部身份正确，再到活动或机器人查看积分。',
      ] }),
      section('conflict', '过期、冲突或结果不确定', [
        '提示过期时重新生成，勿反复使用旧码。提示该身份已绑定其他本站账户时，不会覆盖原归属；先登录原账户解除，无法访问时联系管理员核对。',
        '发送后超时先刷新关联列表。已经显示正确身份就无需再绑定；没有结果时可向机器人重试核对，必要时重新生成绑定码。',
        '邀请码和返现链接用于邀请关系，不能证明账号所有权，也不能替代一次性绑定码。',
      ]),
      section('unbound', '解除关联与积分去向', [
        '在已关联账号旁点解除，核对身份并确认。解除后该外部身份不能继续使用本站积分，已入账积分保留在本站账户。',
        '符合归并条件的旧外部积分在绑定时一并归入本站；另一个已有本站账户不会被自动合并。解绑再绑定也不会重置当天签到资格。',
      ]),
      section('game', '在站内活动中使用', [
        '从导航进入站内活动中心，使用当前本站身份读取统一积分。开通、签到和绑定入口与个人中心指向同一账户。',
        '遇到扣分任务结果不明，保存订单标识并由管理员核对成功或退款。不要通过重复操作或换绑来覆盖原记录。',
      ], { links: [{ label: '站内活动', to: '/activities/game' }] }),
    ] },
    { id: 'affiliate-guide', category: '站内操作', title: '邀请与返现记录', description: '查看自己的邀请关系、返现与余额转入记录。', sections: [
      section('invite', '分享本人邀请入口', [
        '进入邀请返现页面，复制自己的邀请链接或邀请码。受邀用户应在注册流程中按要求使用，不要把别人的邀请码当作自己的。',
        '邀请奖励条件、比例及是否开放以页面配置和实际记录为准；分享链接不代表返现已经产生。',
      ], { links: [{ label: '邀请返现', to: '/affiliate' }] }),
      section('records', '核对返现', [], { steps: [
        '打开独立的返现记录页，选择日期范围。',
        '核对该范围内的记录与汇总；改变筛选后同时检查记录条数和金额。',
        '如需转入余额，按页面开放的操作执行，并确认返现余额及账户余额变化。网络未知时先查转入记录，避免重复提交。',
      ], links: [{ label: '我的返现记录', to: '/affiliate/rebates' }] }),
      section('separate', '返现不是活动积分', [
        '返现金额与活动积分使用不同单位和规则；积分邀请奖励也不等于消费返现。',
      ]),
    ] },
  ]
}

export function toolDocs(base: string, isSubsite = false): DocPage[] {
  const address = section('fields', '本站连接参数', [], { table: table(['字段', '填写内容'], [
    ['API Key', '本站为此工具创建的专用密钥'],
    ['Base URL', base + '/v1'],
    ['Model ID', '当前密钥可用的完整模型 ID'],
    ['组织 / 项目 ID', '一般留空，不填写本站邮箱或用户编号'],
  ]) })
  const overviewRows: string[][] = [
    ...(isSubsite ? [] : [['桌面一键接入（推荐 Win / Mac）', 'OHLAO 助手：支持 Antigravity、DSH、OpenCode、Claude Code、Codex、Gemini CLI、Magpie、Pi', 'ZIP 绿色免安装、本机加密、自动备份与一键切回官方']]),
    ['Agent 全端配置中心', '电脑端 10+ 编程 Agent + 手机端 4 大聊天 App 协议矩阵与避坑', '按客户端查看 Base URL、一键导入与排错清单'],
    ['编程助手', 'Codex、Claude Code、Gemini CLI、Cline、Roo Code、Cursor', '协议、工具调用、模型上下文能力'],
    ['多协议终端与代理', 'OpenCode、OpenClaw、DSH、Pi、Magpie', '按模型家族分流多协议与目录同步'],
    ['聊天与知识库（含手机端）', 'Cherry Studio、Chatbox、Kelivo、RikkaHub、Open WebUI', '聊天模型与向量模型分别配置，手机端直连免中转'],
    ['自动化流程', 'Dify、n8n', '运行工作流的服务器能够访问本站'],
    ['自己写程序', 'Python / Node.js SDK、cURL / Postman', '密钥只放可信的本机或服务端'],
  ]
  const overviewLinks = [
    link('Agent 与全端配置指南', 'agent-setup'),
    ...(isSubsite ? [] : [link('OHLAO 助手（Win / Mac 一键配置）', 'ohlao-assistant')]),
    link('Codex', 'codex'), link('Claude Code', 'claude-code'), link('Gemini CLI', 'gemini-cli'), link('OpenCode / OpenClaw', 'opencode'), link('Cline', 'cline'), link('Roo Code', 'roo-code'), link('Cursor', 'cursor'), link('Cherry Studio', 'cherry-studio'), link('Chatbox', 'chatbox'), link('Open WebUI', 'open-webui'), link('Dify', 'dify'), link('n8n', 'n8n'), link('SDK 与调试', 'sdk-tools'),
  ]
  const assistantPage: DocPage[] = isSubsite ? [] : [{
    id: 'ohlao-assistant',
    category: '工具教程',
    title: 'OHLAO 助手（Win / Mac 一键多端）',
    description: 'Windows 与 macOS（Apple Silicon / Intel）绿色 ZIP 桌面客户端，一键接入 8 大编程与终端工具，支持多协议分流、Claude 槽位跑 GPT 与无损切回官方。',
    sections: [
      section('download', '获取客户端（ZIP 绿色免安装）', [
        '统一采用 ZIP 压缩包分发，减小下载体积并降低浏览器误拦风险；解压即用，无需安装额外运行库。支持 Windows 10/11 64 位及 macOS 12+（Apple Silicon M 系列芯片与 Intel 芯片）。',
        '所有安装包均在下方提供官方 SHA-256 校验文件，下载后可用 `certutil -hashfile <文件> SHA256`（Windows）或 `shasum -a 256 <文件>`（macOS）核对一致性。',
      ], {
        downloads: [
          { label: '下载 Windows 64 位（v2.0.0 ZIP）', href: '/downloads/OHLAO-Assistant-v2.0.0-win-x64.zip', filename: 'OHLAO-Assistant-v2.0.0-win-x64.zip', meta: '绿色免安装 · 约 6.5 MB' },
          { label: '下载 macOS Apple Silicon M 系列（v2.0.0 ZIP）', href: '/downloads/OHLAO-Assistant-v2.0.0-mac-arm64.zip', filename: 'OHLAO-Assistant-v2.0.0-mac-arm64.zip', meta: 'M1 / M2 / M3 / M4 · 含 .app 包 · 约 5.9 MB' },
          { label: '下载 macOS Intel（v2.0.0 ZIP）', href: '/downloads/OHLAO-Assistant-v2.0.0-mac-x64.zip', filename: 'OHLAO-Assistant-v2.0.0-mac-x64.zip', meta: 'Intel x86_64 · 含 .app 包 · 约 6.2 MB' },
          { label: '查看 / 下载 SHA-256 校验文件', href: '/downloads/SHA256SUMS.txt', filename: 'SHA256SUMS.txt', meta: '全平台校验指纹' },
        ],
      }),
      section('first-run-and-security', '首次打开放行与安全架构', [
        '由于本工具为独立编译、未购置商业代码签名证书 / Apple 商业公证，系统首次运行时会出现常见拦截提示（不代表程序存在病毒，可先核对上方 SHA-256）：',
        '安全架构方面：内置控制服务仅监听本机回环地址 `127.0.0.1` 随机端口（外网与局域网无法访问），强制校验 Host/Origin、每次启动随机生成 32 字节 Session Token 并启用 `X-Frame-Options: DENY` 与严格 CSP；无任何第三方遥测或后台上报，仅在你主动测速、查余额或拉取模型时直连本站网关。',
        '凭据与文件权限：助手自身保存的 API Key 在 Windows 上由系统 DPAPI 绑定当前账户加密，在 macOS 上通过系统钥匙串（Keychain）+ 本机 `0600` 密钥 AES-256-GCM 加密；写入第三方工具配置（如 `~/.claude/settings.json`、`~/.codex/auth.json`）时统一采用 `0600` 仅当前用户可读权限，并在首次修改前留存唯一 `.bak-ohlao` 原版备份。',
      ], {
        steps: [
          'Windows 首次双击 `OHLAO 助手.exe` 若弹出 SmartScreen「Windows 已保护你的电脑」，点击「更多信息」→「仍要运行」即可。',
          'macOS 解压 ZIP 后，可直接双击包内附带的「首次打开-解除隔离并启动.command」，或在终端执行 `xattr -cr "OHLAO 助手.app" && open "OHLAO 助手.app"` 解除下载隔离属性；建议随后将 `OHLAO 助手.app` 拖入「应用程序」目录。',
          '在 macOS 上使用 Antigravity 通道写入垫片后，助手会自动调用系统 `codesign` 做本机临时重签；若系统提示权限受限，其余 7 大工具仍可 100% 独立使用。',
        ],
      }),
      section('supported-clients', '支持的 8 大客户端', [
        '客户端采用左侧边栏分端切换，所有工具均可共享全局默认 KEY 或单独绑定专用 KEY，并实时查询钱包余额与节点延迟。',
        '首次写入任何本地配置前均会自动生成 `.bak-ohlao` 单份原版备份，随时点击“切换为官方账号”即可无损恢复或删除接入项。',
      ], {
        table: table(['客户端', '配置位置与机制', '核心特性'], [
          ['Antigravity', '网关模式切换与本地扩展包目录', '支持三节点优选、加密多 KEY 池与扩展包一键托管'],
          ['DSH', 'cordis.patch.yml（保留原注释与 !!js 标签）', '支持 5 种协议模式、实时拉取模型并一键回滚'],
          ['OpenCode', '~/.config/opencode/opencode.json', '支持全协议按模型家族自动拆分及 4 种单协议模式'],
          ['Claude Code', '~/.claude/settings.json', '支持 5 槽位环境变量映射（可配合服务端跑 GPT）'],
          ['Codex', '~/.codex/config.toml & auth.json（保留注释）', '支持默认模型、model_catalog_url 同步与无损切回'],
          ['Gemini CLI', '~/.gemini/.env & settings.json', '一键写入 v1beta 端点与鉴权，随时切回官方 OAuth'],
          ['Magpie', 'magpie://import 一键唤起 + magpie import -y CLI', '官方推荐“一键加入”或 CLI 静默写入，不破坏原配置'],
          ['Pi', '~/.pi/agent/models.json', '完整写入多协议模型配置、支持拉取模型与一键移除'],
        ]),
      }),
      section('quickstart-steps', '三步快速上手（支持官网一键直连与托盘快切）', [
        '所有 API Key 均在本地加密保存（Windows DPAPI / macOS Keychain + AES-256-GCM），不会同步到外部云端。',
        '新版助手支持 `ohlao://connect` 快捷协议（带官方域名白名单与弹窗二次确认）：运行一次桌面端后，直接在控制台「API 密钥」列表点击「一键直连助手」即可自动入库并下发所选客户端，无需手动复制粘贴。',
        '常驻系统托盘后，左键单击托盘图标即可打开「快捷控制台」：实时查看余额、今日缓存命中率、一键切换省钱 / 稳定 / 极速场景 Profile，以及对各端分组做显式确认热切。',
      ], {
        steps: [
          '解压下载的 ZIP 包并运行 `OHLAO 助手`（Windows 双击 `.exe`，macOS 运行 `.app`），程序会自动注册 `ohlao://` 协议并常驻托盘。',
          '在控制台「API 密钥」页点击「一键直连助手」自动导入，或在助手内点击「+ 添加 KEY」粘贴本站创建的 API Key。',
          '在左侧边栏选择需要接入的工具（或打开顶栏「⚡ 快捷」面板 / 「🩺 体检」排除环境变量冲突），点击写入后重启对应 CLI 即可使用。',
        ],
        links: [{ label: '创建 API 密钥', to: '/keys' }, { label: '模型广场选型', to: '/catalog' }],
      }),
      section('cli-doctor', 'Linux / SSH / 极客 CLI 与一键体检（ohlao doctor）', [
        '桌面助手同源内置极轻 CLI，可在服务器、WSL 或任意终端直接诊断环境变量冲突、查实时余额与缓存率，以及按单会话隔离环境变量启动 Agent（零污染全局配置文件）：',
      ], {
        code: [
          {
            label: '一行安装与常用命令',
            code: [
              '# macOS / Linux / WSL 一行安装',
              'curl -fsSL https://craft.ohlaoai.com/install.sh | sh',
              '',
              '# Windows PowerShell 一行安装',
              'irm https://craft.ohlaoai.com/install.ps1 | iex',
              '',
              '# 常用排障与隔离启动命令',
              'ohlao doctor                     # 一键检查 8 端环境变量冲突、代理与节点 RTT',
              'ohlao quota                      # 终端查看全部已保存 KEY 余额与今日缓存率',
              'ohlao claude --key "极速组"       # 仅当前窗口使用指定分组 KEY，不改全局配置',
            ].join('\n'),
          },
        ],
      }),
      section('multi-protocol', '多协议分流（OpenCode / DSH / Pi）', [
        'OpenCode、DSH 与 Pi 统一支持 5 种协议切换，满足不同模型家族对原生端点的要求：',
        '选择「全协议分流（默认）」时，助手会先探测当前 KEY 实际可用的模型列表，并按模型家族自动拆分配置为 Anthropic Messages、OpenAI Responses、Gemini v1beta 与 OpenAI Chat Completions 4 路提供者，使同一客户端同时原生驱动 Claude、GPT 与 Gemini。',
        '如需固定单一路线，也可手动切换为 Anthropic 原生、OpenAI Responses、OpenAI Chat 兼容或 Gemini v1beta 任一单协议模式，并支持点击「拉取模型」实时同步可用模型 ID。',
      ]),
      section('claude-gpt', '在 Claude Code 中运行 GPT 模型', [
        '当你在本站为密钥绑定的分组已开启 OpenAI / Codex 到 `/v1/messages` 的服务端调度时，Claude Code 也可以直接调用 GPT 系列模型。',
        '在助手的「Claude Code」页面点击「拉取模型」选择目标 GPT 模型，然后点击「填全槽位」，助手会自动将主模型及 Opus / Sonnet / Haiku / SmallFast 4 个子槽位变量统一映射至该模型并写入 `~/.claude/settings.json`，避免子任务意外请求未映射的 Claude 默认名。',
        '如果分组仅开放标准 OpenAI / Responses 协议，也可以通过助手接入「Magpie」后在本地由 Magpie 承担协议转换。',
      ], { links: [link('Claude Code 接入说明', 'claude-code')] }),
      section('magpie-import', 'Magpie 3 秒一键导入', [
        '在控制台「API 密钥」列表点击「导入到 Magpie」（或在 OHLAO 助手的「Magpie」页面点击「一键加入 Magpie」），会通过官方 `magpie://import` 协议一次性自动写入 Chat、Responses、Anthropic 与 Gemini v1beta 四路协议及 `/v1/usage` 余额地址，全程不覆盖你的其他供应商配置。',
      ]),
      verify,
    ],
  }]
  return [
    { id: 'client-tools', category: '工具教程', title: '工具接入总览', description: '先选工具，再按协议配置；每类工具都有单独教程。', sections: [
      section('choose', '按使用场景选入口', [], { table: table(['使用场景', '教程', '先确认'], overviewRows), links: overviewLinks }),
      section('address', '地址不是所有工具都填一样', [], { table: table(['工具 / 字段', '本站地址'], [
        ['OpenAI SDK、Cline、Roo Code、Open WebUI', base + '/v1'],
        ['Codex Responses 提供商', base + '/v1'],
        ['Claude Code ANTHROPIC_BASE_URL', base],
        ['Cherry Studio 旧版 API Host', base + '（核对下方最终路径预览）'],
        ['直接 HTTP Chat 请求', base + '/v1/chat/completions'],
        ['Gemini 原生请求', base + '/v1beta/models/YOUR_MODEL_ID:generateContent'],
      ]) }),
      section('scope', '接入前检查', [
        '先用“第一次 API 调用”中的最小请求验证这把密钥。不同工具独立建密钥，方便限制和追踪费用。',
        '以下菜单名可能随工具版本调整；以实际界面字段及最终请求路径为准。教程不表示本站已逐一验证每个第三方工具版本，也不替代第三方软件自身的安装和许可要求。',
      ], { links: [link('第一次调用', 'quick-start'), link('密钥管理', 'api-keys')] }),
    ] },
    { id: 'agent-setup', category: '工具教程', title: 'Agent 与全端配置指南', description: '桌面编程 Agent、多协议终端与手机端聊天 App 的一站式 Base URL 速查、一键导入与排错手册。', sections: [
      section('desktop-workflow', '桌面端编程 Agent：4 步极简上手', [
        isSubsite
          ? '无论是终端编程 Agent（Claude Code、Codex、Gemini CLI、OpenCode、Grok Build）还是桌面编辑器（Cursor、VS Code 扩展、Claude Desktop），都可以按以下 4 步完成接入，也可配合 CC Switch 或 Magpie 一键托管多款客户端。'
          : 'Windows 与 macOS 用户可优先使用本站 OHLAO 助手一键写入 8 大客户端；若习惯使用 CC Switch 或 Magpie 管理多供应商，同样支持按以下 4 步快速导入并随时切换。',
      ], {
        steps: [
          '在控制台「API 密钥」页新建一把专用密钥，按需绑定目标平台分组；希望一把密钥跨模型通配多款 Agent 时，可开启「自动分组 / 多平台路由」。',
          isSubsite
            ? '在新建密钥回执弹窗或操作菜单中复制密钥，或在客户端 / CC Switch / Magpie 中选择导入。'
            : '主站用户可打开 OHLAO 助手粘贴密钥一键写入，也可在新建密钥回执弹窗点「导入到 CCS」或使用 Magpie 一键导入。',
          '按下方矩阵核对各客户端的 Base URL（注意区分根地址、/v1 与 /v1beta）与模型 ID，确认启用后保存配置。',
          '务必新开一个终端窗口启动对应 Agent，发送“只回复 OK”完成首通验证，随后在本站「使用记录」核对分组与实际扣费。',
        ],
        links: [
          { label: '前往创建 API 密钥', to: '/keys' },
          ...(isSubsite ? [] : [link('下载 OHLAO 助手（Win / Mac）', 'ohlao-assistant')]),
          { label: '控制台连接指引', to: '/keys/connect' },
          { label: '模型广场选型', to: '/model-plaza' },
        ],
      }),
      section('desktop-matrix', '电脑端 10 大编程 Agent 协议与 Base URL 速查表', [
        '不同 Agent 对路径补全规则不同：Anthropic 与 Gemini 原生客户端往往自行拼接版本路径，而 OpenAI 兼容与 Responses 客户端需要填写带 /v1 的地址。按表核对可避免 90% 的 404 与路径重复问题。',
      ], {
        table: table(['Agent / 客户端', '推荐分组与协议', '典型 Base URL', '接入要点'], [
          ['Claude Code', 'Anthropic 分组 / 兼容调度分组（Messages）', base, 'ANTHROPIC_BASE_URL 填根地址，不要重复拼 /v1'],
          ['Codex', 'OpenAI 分组（Responses）', base + '/v1', 'config.toml 配置 wire_api = "responses" 与 env_key'],
          ['Gemini CLI', 'Gemini 分组（v1beta 原生）', base, '使用 GOOGLE_GEMINI_BASE_URL，原生走 /v1beta'],
          ['Grok Build', 'Grok 分组（OpenAI 兼容）', base + '/v1', '端点补齐 /v1，优先用专有 Grok 分组密钥'],
          ['OpenCode', '多协议 / 按模型家族自动分流', base + '/v1', '可同时拆分 Anthropic / Responses / Gemini / Chat 四路'],
          ['Claude Desktop / MCP', 'Anthropic 分组（经路由托管）', base, '桌面对话与 MCP 工具统一经本地路由或开关转发'],
          ['OpenClaw', '对应平台分组 / 自动分组', base + '/v1', '开源个人助手与网关，按模型协议填写对应端点'],
          ['Hermes / Pi / DSH / Kimi / MiniMax / Antigravity / Oh My Pi', '按模型选分组 / 多协议分流', base + '/v1', '支持按模型家族分流；写入前保留原配置备份'],
          ['Cursor', 'OpenAI 兼容分组', base + '/v1', 'Settings → Models 开启 Base URL 覆盖后填入'],
          ['VS Code 扩展（Cline / Roo Code）', 'OpenAI Compatible 提供商', base + '/v1', 'Plan 与 Act 模式若分开配置需分别核对地址'],
        ]),
        links: [link('Claude Code 详细教程', 'claude-code'), link('Codex 详细教程', 'codex'), link('Gemini CLI 详细教程', 'gemini-cli'), link('OpenCode / OpenClaw', 'opencode'), link('Cline', 'cline'), link('Cursor', 'cursor')],
      }),
      section('magpie-ccs', '多端一键托管（Magpie 与 CC Switch 通用规范）', [
        '使用 Magpie 一键导入（`magpie://import` 深链）时，可将本站四类原生端点一次性写入：Chat 与 Responses 指向 `' + base + '/v1`，Anthropic 指向 `' + base + '`，Gemini 指向 `' + base + '/v1beta`，之后 Claude Code、Codex、Gemini CLI、Pi 等桌面 Agent 即可共用密钥与原生协议。',
        '使用 CC Switch 管理多供应商时，请先在「应用」页安装目标智能体并打开左侧显示开关；导入需要在新建密钥回执弹窗或「查看密钥」明文窗口中触发，启用卡片后务必关闭旧终端并重新打开新窗口。',
      ], {
        code: [{
          label: 'Magpie 参数结构',
          code: `chat=${base}/v1\nresponses=${base}/v1\nanthropic=${base}\ngemini=${base}/v1beta\nwebsite=${base}\nkeys=${base}/keys`,
        }],
      }),
      section('mobile-quickstart', '手机端聊天 App：3 步直连（无需桌面切换器）', [
        '手机端（iOS / Android / HarmonyOS）无需安装桌面切换工具，直接安装支持自带密钥（BYOK）的原生聊天 App，填入本站地址与 API Key 即可开聊。原生 App 在本地保存密钥并直连本站网关，比把密钥填进第三方网页更安全、延迟更低。',
      ], {
        steps: [
          '在本站创建一把专用密钥，选用通用对话分组（注意避开标注“仅限 Claude Code 客户端”的专属分组，以免手机端返回 403）。',
          '安装一款原生手机客户端：跨端首推 Chatbox；追求开源与 Responses / 提示缓存推荐 Kelivo；安卓端可选 RikkaHub；桌面同步用户可选 Cherry Studio Mobile；苹果全家桶（iPhone / iPad / Mac）还可选用支持 iCloud 同步的 OpenCat。',
          '按下方 4×3 协议矩阵填写对应 Base URL 与密钥；Chatbox 用户请务必打开设置里的「改善网络兼容性」开关，拉取或填入模型 ID 后即可对话。',
        ],
      }),
      section('mobile-matrix', '手机端 4×3 协议 Base URL 速查矩阵', [
        '手机端最高频的两个坑：① Gemini 原生地址各家补全策略不同（Chatbox 自动拼 `/v1beta` 只能填裸域名，另外三款必须显式写 `/v1beta`，四款都绝对不能填 `/v1`）；② 绑错“仅限 Claude Code”的分组会触发 403。',
      ], {
        table: table(['手机客户端', 'OpenAI 兼容（推荐）', 'Claude 原生', 'Gemini 原生（重点核对）'], [
          ['Chatbox（iOS / Android）', base + '/v1', base + '/v1', base + '（只填裸域名，客户端自动拼 /v1beta，严禁填 /v1 或 /v1beta）'],
          ['Kelivo（iOS / Android / 鸿蒙）', base + '/v1', base + '/v1', base + '/v1beta（支持 Responses 与地址预览，严禁填 /v1）'],
          ['RikkaHub（Android）', base + '/v1', base + '/v1', base + '/v1beta（不自动补全路径，末尾勿加 /，必须写 /v1beta）'],
          ['Cherry Studio Mobile（iOS / Android）', base + '/v1', base + '/v1', base + '/v1beta（勿粘贴 /chat/completions 后缀，严禁填 /v1）'],
          ['OpenCat（iOS / macOS）', base + '/v1', '—（优先走 OpenAI 兼容）', '—（按应用内自定义端点说明填写）'],
        ]),
      }),
      section('troubleshooting', '高频排错与避坑 FAQ', [
        '• 切换供应商或更新配置文件后，终端里仍报 401 或走旧地址：旧终端窗口可能残留之前手工 `export` / `$env:` 设定的环境变量（环境变量优先级高于配置文件）。请完全关闭旧终端并新开窗口后重试，同时核对密钥未过期且余额充足。',
        '• 返回 403 Forbidden 或提示 Model is not available：排查账户余额、密钥独立额度/时间窗限制、IP 白名单、分组模型权限，以及是否误把通用客户端/手机 App 绑定到了“仅限 Claude Code”的专属分组。',
        '• Chatbox 手机端「改善网络兼容性」是什么原理？安全吗？开启后请求改为通过原生网络层直接发往本站网关，绕过手机 WebView 的跨域（CORS）拦截，密钥不会经过任何第三方中继（仅原生客户端具备，不建议在第三方网页版粘贴密钥）。',
        '• 点击深链（`ccswitch://` 或 `magpie://`）无反应：深链依赖系统已注册对应协议。Windows 便携版需先手动启动一次或改用安装版，浏览器弹出外部协议拦截提示时点击“始终允许”；也可直接展开手动配置项复制粘贴参数。',
        '• 在客户端内安装 Codex / Gemini CLI 等基于 npm 的工具失败：先在终端运行 `node -v` 确认已安装受支持的 Node.js 版本并检查本机代理网络，确认正常后再重试安装。',
      ], { links: [link('错误码与安全重试', 'errors'), link('使用记录与核对', 'usage-records')] }),
      verify,
    ] },
    { id: 'gemini-cli', category: '工具教程', title: 'Gemini CLI 接入', description: '通过原生 v1beta 端点配置 ~/.gemini/.env 与 settings.json，与官方 OAuth 无损切换。', sections: [
      section('setup', '配置原生环境变量', [
        'Gemini CLI 使用 Google 原生 `/v1beta` 协议。推荐通过 `~/.gemini/.env` 或当前终端环境变量注入 `GOOGLE_GEMINI_BASE_URL` 与 `GEMINI_API_KEY`，不要在 Base URL 末尾额外拼接 `/v1`。',
        isSubsite
          ? '先在控制台确认你的密钥已绑定支持 Gemini 原生接口的分组，再按下方系统示例配置。'
          : 'Windows / macOS 用户可直接在 OHLAO 助手中一键写入 `~/.gemini/.env` 与 `settings.json` 并随时无损切回官方 OAuth，也可按下方示例手动配置。',
      ], {
        code: [
          { label: '~/.gemini/.env', code: `GOOGLE_GEMINI_BASE_URL=${base}\nGEMINI_API_KEY=<YOUR_API_KEY>\nGEMINI_MODEL=YOUR_MODEL_ID` },
          { label: 'macOS / Linux', code: `export GOOGLE_GEMINI_BASE_URL=${JSON.stringify(base)}\nexport GEMINI_API_KEY="$SUB2API_API_KEY"\ngemini` },
          { label: 'PowerShell', code: `$env:GOOGLE_GEMINI_BASE_URL = ${JSON.stringify(base)}\n$env:GEMINI_API_KEY = $env:SUB2API_API_KEY\ngemini` },
        ],
        links: [
          ...(isSubsite ? [] : [link('用 OHLAO 助手一键配置 Gemini CLI', 'ohlao-assistant')]),
          link('Gemini 原生接口文档', 'gemini'),
        ],
      }),
      section('settings', 'settings.json 鉴权模式与排错', [
        '若之前登录过 Google 官方 OAuth 账号，请在 `~/.gemini/settings.json` 中确认 `security.auth.selectedType` 为 `"gemini-api-key"`，避免工具继续走旧 OAuth 会话导致请求未到达本站。',
        '修改 `.env` 或 `settings.json` 后需重启终端里的 `gemini` 进程；若遇 404，请重点检查地址里是否误填了 `/v1` 或模型 ID 未包含在当前分组白名单中。',
      ], {
        code: [{ label: '~/.gemini/settings.json', code: JSON.stringify({ security: { auth: { selectedType: 'gemini-api-key' } } }, null, 2) }],
      }),
      verify,
    ] },
    { id: 'opencode', category: '工具教程', title: 'OpenCode / OpenClaw 多协议接入', description: '按模型家族拆分原生端点，让同一终端同时驱动 Claude、GPT 与 Gemini。', sections: [
      section('opencode-config', 'OpenCode 多协议配置（~/.config/opencode/opencode.json）', [
        'OpenCode 支持在同一份 `opencode.json` 中声明多个 Provider。推荐按模型家族拆分原生协议（Anthropic Messages 走根地址、OpenAI Responses / Chat 走 `/v1`、Gemini 走 `/v1beta`），避免跨协议转换损耗 Prompt 缓存与思考链特性。',
      ], {
        code: [{
          label: 'opencode.json 示例',
          code: JSON.stringify({
            $schema: 'https://opencode.ai/config.json',
            provider: {
              gateway_openai: {
                npm: '@ai-sdk/openai',
                name: 'Gateway OpenAI',
                options: { baseURL: base + '/v1', apiKey: '{env:SUB2API_API_KEY}' },
                models: { 'YOUR_OPENAI_MODEL_ID': { name: 'YOUR_OPENAI_MODEL_ID' } },
              },
              gateway_anthropic: {
                npm: '@ai-sdk/anthropic',
                name: 'Gateway Anthropic',
                options: { baseURL: base + '/v1', apiKey: '{env:SUB2API_API_KEY}' },
                models: { 'YOUR_CLAUDE_MODEL_ID': { name: 'YOUR_CLAUDE_MODEL_ID' } },
              },
            },
          }, null, 2),
        }],
        links: [
          ...(isSubsite ? [] : [link('用 OHLAO 助手自动拉取并按家族分流', 'ohlao-assistant#multi-protocol')]),
          link('Agent 与全端配置指南', 'agent-setup'),
        ],
      }),
      section('openclaw', 'OpenClaw 与多端代理要点', [
        'OpenClaw、DSH、Pi 等终端 Agent 接入本站时，先确认密钥绑定的分组是否涵盖所需模型；使用通用 OpenAI 协议时 Base URL 填 `' + base + '/v1`，使用 Anthropic 原生协议时按客户端规则填 `' + base + '`（或按其 SDK 要求填 `' + base + '/v1` 并观察实际请求路径避免 `/v1/v1`）。',
        '修改配置后先执行一条极简文本对话并在本站「使用记录」确认命中的分组与缓存命中率，再开启多步 Agent 工具调用。',
      ]),
      verify,
    ] },
    ...assistantPage,
    { id: 'mobile-clients', category: '手机端', title: '手机端 App 接入（iOS / Android）', description: 'Kelivo、RikkaHub、OpenCat、ChatBox Mobile 与 Pal Chat 等移动端客户端的一站式 Base URL 与模型配置指南。', sections: [
      section('overview', '推荐客户端与协议速查', [
        '手机端聊天 App 普遍支持自定义 OpenAI / Anthropic / Gemini 兼容服务商。使用本站一把应用密钥即可同时在多款手机客户端与桌面端共享余额和分组权限。',
      ], {
        table: {
          headers: ['客户端', '平台', '推荐协议', 'Base URL 填法'],
          rows: [
            ['Kelivo', 'iOS / Android', 'OpenAI / Anthropic / Gemini', 'OpenAI 填 `' + base + '/v1`；Anthropic 填 `' + base + '`'],
            ['RikkaHub', 'Android', 'OpenAI / Anthropic / Gemini', '按对应协议填入 `' + base + '/v1` 或 `' + base + '`'],
            ['OpenCat', 'iOS / macOS', 'OpenAI / Claude', '自定义 Host 填 `' + base + '/v1` 并手动拉取或添加模型 ID'],
            ['ChatBox Mobile', 'iOS / Android', 'OpenAI Compatible / Claude', 'API 域名填 `' + base + '/v1`，粘贴本站应用密钥'],
            ['Pal Chat', 'iOS', 'OpenAI Compatible', '在 Custom Provider 填入 `' + base + '/v1` 与 API Key'],
          ],
        },
      }),
      section('steps', '三步完成手机端接入', [], {
        steps: [
          '在控制台「API 密钥」为手机端单独创建一个密钥（例如命名为 `mobile-daily`），绑定常用对话与多模态分组，方便随时单独停用或查看用量。',
          '打开手机端 App 的「模型服务商 / 自定义接口」设置，选择对应协议并填写 Base URL（OpenAI 协议填 `' + base + '/v1`，Anthropic 原生协议填 `' + base + '`），粘贴刚创建的密钥。',
          '点击「获取模型列表」或手动填入模型广场中的精确模型 ID，先发一条简短消息并在控制台「使用记录」确认命中分组与响应速度。',
        ],
      }),
      section('tips', '移动端实用建议', [
        '若客户端自带「自动补全 `/v1`」开关，请核对预览请求路径确保最终为 `' + base + '/v1/chat/completions` 或 `' + base + '/v1/messages`，避免出现重复路径。',
        '移动网络切换（Wi-Fi ↔ 5G）时流式回复偶发中断属于正常现象，本站服务端已做连接容错，重新发起即可，切勿在短时间内连续重复提交图像或视频生成任务。',
      ], {
        links: [
          { label: '去控制台创建手机端密钥', to: '/keys' },
          { label: '查看模型广场与精确模型 ID', to: '/catalog' },
          link('Agent 与全端配置指南', 'agent-setup'),
        ],
      }),
      verify,
    ] },
    { id: 'cherry-studio', category: '工具教程', title: 'Cherry Studio', description: '添加本站服务商、同步模型并开始对话。', sections: [
      section('setup', '添加服务商', [], { steps: [
        '进入设置 → 模型服务，添加自定义服务商，名称可填“OH LAO”。',
        '按密钥分组选择 OpenAI、Anthropic 或 Gemini 兼容协议；首次可先验证 OpenAI Chat 文本。',
        '填写本站密钥。旧版 API Host 填根地址；新版按协议分别配置地址，并检查输入框下方的最终请求路径。',
        '同步模型后，把需要的模型加入列表，或手工添加完整模型 ID；打开服务商启用开关。',
        '回到聊天页选择刚添加的服务商与模型，新建会话。',
      ] }),
      section('paths', '检查地址拼接', [
        '普通 OpenAI Chat 的最终地址应为 ' + base + '/v1/chat/completions；若出现 /v1/v1 或重复 chat/completions，调整地址前缀。',
        'Cherry Studio 部分版本的尾部“/”和“#”会改变路径补全规则。没有特殊需求时不添加“#”，以界面预览验证完整端点。',
      ]),
      verify,
      section('issues', '能聊天但其他功能失败', [
        '知识库需要独立的 Embedding 模型；联网搜索可能使用另一套搜索服务。聊天连通不会自动给这些服务授权。',
        '模型检查失败时，确认检查选用的是当前分组可用的聊天模型；先关闭不必要的工具和多模态参数，再逐项验证。',
      ], { resources: [{ label: 'Cherry Studio 服务商设置', href: 'https://cherryai.com/docs/en/pre-basic/settings/providers/' }] }),
    ] },
    { id: 'chatbox', category: '工具教程', title: 'Chatbox', description: '使用自己的 API Key 连接本站。', sections: [
      section('setup', '配置自定义服务商', [], { steps: [
        '在 Chatbox 设置中打开模型服务商 / 自定义服务商，选择使用自己的 API Key。',
        '选择 OpenAI 兼容协议，填写本站密钥；API Host 或 Base URL 按该版本的路径预览配置。',
        '将模型 ID 设为当前密钥实际可用的模型，保存并在会话中选用此服务商。',
      ] }),
      section('fields', '核对请求目标', [
        '若字段要求 Base URL，使用 ' + base + '/v1；若字段要求完整 API 路径，使用 ' + base + '/v1/chat/completions。最终路径只出现一次 /v1。',
        '选择 Chatbox 自带服务与选择自己的 API Key 是不同计费方式。本站余额不会自动变成 Chatbox 自有服务额度。',
      ]),
      verify,
      section('issues', '常见问题', [
        '保存后新会话仍用旧模型时，在会话模型选择器里重新选择。部分扩展功能可能依赖 Chatbox 自身服务或其他模型，需分别确认。',
        '连通但图片报错时，检查该模型是否支持视觉输入；不要仅按模型名字推断功能。',
      ], { resources: [{ label: 'Chatbox 自带密钥说明', href: 'https://chatboxai.app/en/guide/byok' }] }),
    ] },
    { id: 'cline', category: '工具教程', title: 'Cline', description: '为编程任务配置 OpenAI Compatible 提供商。', sections: [
      section('setup', '设置模型提供商', [], { steps: [
        '安装并打开 Cline，在设置中把 API Provider 设为 OpenAI Compatible。',
        '填写下表中的 Base URL、API Key 和 Model ID。不要选择 Azure 身份验证，也不要误填官方服务商的地址。',
        '按模型实际能力设置上下文、最大输出、图片和工具支持；不确定的能力不要直接全部打开。',
        '如果 Plan / Act 使用不同配置，分别核对两者的提供商与模型。',
      ] }),
      address, verify,
      section('usage', '开始一个小任务', [
        '先让它解释一个小文件，再试允许范围内的修改。读取文件、执行命令和写入的权限由 Cline 控制，API 连接成功不代表应该自动批准全部操作。',
        '长历史和反复工具循环会增加输入；按独立任务建立会话。Cline本地显示的单价不一定包含本站倍率，以本站使用记录核对。',
      ], { resources: [{ label: 'Cline OpenAI Compatible 设置', href: 'https://docs.cline.bot/provider-config/openai-compatible' }] }),
    ] },
    { id: 'roo-code', category: '工具教程', title: 'Roo Code', description: '使用独立配置连接本站编程模型。', sections: [
      section('setup', '创建提供商配置', [], { steps: [
        '打开 Roo Code 设置，新建或编辑配置，API Provider 选择 OpenAI Compatible。',
        '填写本站 Base URL、专用 API Key 和完整模型 ID，保存为易识别的配置。',
        '按模型能力设置上下文和最大输出，检查当前模式使用的是否为这套配置。',
      ] }),
      address, verify,
      section('issues', '工具或长上下文失败', [
        '普通文本可用而工具调用报错时，核对所选模型与分组是否支持工具协议；不要仅靠调大上下文上限处理。',
        '切换配置后应新建一个小任务验证。执行代码和修改文件的审批由工具本身管理，不因接入本站而改变。',
      ], { resources: [{ label: 'Roo Code 兼容提供商配置', href: 'https://docs.roocode.com/providers/openai-compatible' }] }),
    ] },
    { id: 'cursor', category: '工具教程', title: 'Cursor', description: '核对自定义密钥和 Base URL 支持范围。', sections: [
      section('scope', '先确认你的版本支持什么', [
        '打开 Cursor Settings → Models，查看当前版本和账户是否提供自定义 API Key 及 OpenAI Base URL 覆盖。没有地址覆盖选项时，不要把本站密钥填进只能访问原厂的入口。',
        '自定义密钥并不接管 Cursor 全部能力；例如 Tab 补全使用其自身模型。不同版本或套餐的可用能力以 Cursor 界面为准。',
      ]),
      section('setup', '配置与验证', [], { steps: [
        '为 Cursor 创建本站专用密钥，选用与客户端协议一致的分组。',
        '在支持自定义地址的设置中，填入 ' + base + '/v1 和本站密钥，保存 / 验证。',
        '添加本站可用的完整模型 ID，在聊天模型选择器中明确选择它，先发一个简短问题。',
      ] }),
      verify,
      section('issues', '验证失败时', [
        '检查覆盖地址是否生效、模型是否为客户端支持类型，以及请求是否真的到达本站。Cursor 的验证模型与实际选择的模型可能不同。',
        '如果当前版本不允许这个接入方式，可在同一编辑器中使用支持自定义提供商的 Cline 或 Roo Code；不要绕过客户端自身限制。',
      ], { links: [link('Cline', 'cline'), link('Roo Code', 'roo-code')], resources: [{ label: 'Cursor 自定义 API Key 说明', href: 'https://cursor.com/docs/settings/api-keys' }] }),
    ] },
    { id: 'open-webui', category: '工具教程', title: 'Open WebUI', description: '由管理员添加模型连接，再分配给站内用户。', sections: [
      section('setup', '添加连接', [], { steps: [
        '使用 Open WebUI 管理员账户进入设置 → Admin → Connections，添加 OpenAI 兼容连接。',
        'URL 填 ' + base + '/v1，API Key 填本站专用密钥；不要把本站用户登录密码放入此处。',
        '验证连接并保存，按需限制 Model IDs；使用本站返回的完整模型 ID。',
        '回到聊天页选择模型，发起一次真实对话，再核对本站用量。',
      ] }),
      section('network', '谁在发请求', [
        '普通服务器连接由 Open WebUI 服务端发起。部署在 Docker 时，“localhost”指容器本身；请用本站公网 API 地址，并确认容器出口能访问。',
        '管理员共享连接的消费会计入同一本站密钥。按应用或团队设置独立密钥和预算，不要把全站管理员密钥共享给普通用户。',
      ]),
      verify,
      section('issues', '模型列表与知识库', [
        '连接验证主要检查模型发现接口，仍需真实聊天验证。知识库还要单独选择可用的向量模型和对应连接。',
        '本站支持哪些端点取决于分组；不要因为 Open WebUI 有上传文件、音频或图像开关就认为当前模型全部可用。',
      ], { resources: [{ label: 'Open WebUI 兼容连接说明', href: 'https://docs.openwebui.com/getting-started/quick-start/connect-a-provider/starting-with-openai-compatible/' }] }),
    ] },
    { id: 'dify', category: '工具教程', title: 'Dify', description: '配置模型提供商，完成一个最小聊天或工作流。', sections: [
      section('setup', '接入模型', [], { steps: [
        '使用工作空间所有者或管理员账户，打开模型供应商；新版位于 Integrations → Model Provider。',
        '安装支持 OpenAI API 兼容地址的提供商插件，添加模型凭据。插件名称与字段按当前版本为准。',
        '模型名称填本站完整模型 ID；模型类型选 LLM / Chat，Endpoint URL 填 ' + base + '/v1，API Key 填本站专用密钥。',
        '保存并验证；新建最小应用，在 LLM 节点明确选择这个模型，把输入变量连到用户消息，再连接输出。',
        '先运行一个短问题，确认节点输出和本站使用记录。成功后再加入知识库、工具或循环。',
      ] }),
      section('knowledge', '知识库不是只配一个聊天模型', [
        '向量化需要单独配置 Text Embedding 模型。生成回答的 LLM 与向量模型职责不同，不能互相替代。',
        '更换向量模型前先确认已有索引维度与重建方案，避免旧向量和新查询不匹配。',
      ]),
      verify,
      section('issues', '云端、自部署与错误定位', [
        '云端工作空间和自部署服务器各有自己的网络出口。浏览器能打开本站，不代表插件进程一定能访问。',
        '验证模型失败时，查看插件错误与实际发出的路径，排除重复 /v1、模型类型错误和不支持的参数。不要把 Dify 的应用 API Key 误当本站模型密钥。',
      ], { resources: [{ label: 'Dify 模型供应商管理', href: 'https://docs.dify.ai/en/use-dify/workspace/model-providers' }] }),
    ] },
    { id: 'n8n', category: '工具教程', title: 'n8n', description: '从最小 LLM 工作流开始，再添加自动化步骤。', sections: [
      section('setup', '配置 Chat Model', [], { steps: [
        '为工作流新建 OpenAI 类型凭据，密钥使用本站专用 API Key；保存到 n8n 凭据库，不写进公开工作流 JSON。',
        '添加 Manual Trigger 和 Basic LLM Chain，并连接 OpenAI Chat Model 子节点。',
        '在节点或其凭据提供的 Base URL 选项中设置 ' + base + '/v1；确认最终调用的是本站。',
        '选择本站完整模型 ID。先使用 Chat Completions；只有分组支持时才开启 Use Responses API。',
        '用固定短输入手动执行，检查节点输出和本站用量，再开启定时触发或批量流程。',
      ] }),
      section('http', '没有自定义地址选项时', [
        '可以使用 HTTP Request 节点调用 ' + base + '/v1/chat/completions：POST、JSON正文，Bearer凭据选本站密钥，body含model与messages。',
        '先用非流式响应读取 choices[0].message.content。失败进入错误处理分支；不要无条件让整个工作流从头重复执行。',
      ], { links: [link('Chat Completions 请求体', 'chat-completions')] }),
      verify,
      section('retry', '重试和工具循环', [
        '为失败重试设置次数和退避，区分限流、余额不足和未知结果。模型节点可能被上层循环多次执行，需要同时检查工作流执行次数。',
        '发邮件、转账或写入数据库等步骤应有业务幂等标识。生成超时不代表这些步骤没有执行，先查运行记录，再恢复失败步骤。',
      ], { resources: [{ label: 'n8n OpenAI Chat Model', href: 'https://docs.n8n.io/integrations/builtin/cluster-nodes/sub-nodes/n8n-nodes-langchain.lmchatopenai/' }] }),
    ] },
    { id: 'sdk-tools', category: '工具教程', title: 'SDK、cURL 与 Postman', description: '用最少依赖确认接口，再接入你的业务程序。', sections: [
      section('install', '准备 Python 或 Node.js SDK', [
        'Python 在项目虚拟环境中安装 openai；Node.js 在项目目录安装 openai。然后使用快速开始中的对应代码，设置本站 Base URL 和环境变量。',
        'SDK调用参数与模型能力对应。设置合适的超时，并核对 SDK 自身重试与业务层重试，避免两层重试相乘。',
      ], { code: [{ label: 'Python', code: 'python -m pip install openai' }, { label: 'Node.js', code: 'npm install openai' }], links: [link('Python / Node.js 完整调用示例', 'quick-start')] }),
      section('postman', 'Postman 第一次调用', [], { steps: [
        '新建 POST 请求，URL 填 ' + base + '/v1/chat/completions。',
        'Authorization 选 Bearer Token，填本站密钥或私有环境变量；不要共享含密钥的集合。',
        'Body 选 raw → JSON，填 Chat Completions 文档的 model 与 messages，先保持 stream=false。',
        '发送后查看 HTTP状态、JSON错误或choices内容，并在本站使用记录中核对。',
      ], links: [link('请求示例', 'chat-completions')] }),
      section('shell', '终端差异', [
        '文档的多行 cURL 使用 Bash / Zsh 的反斜线续行。Windows PowerShell 可使用 curl.exe，并按 PowerShell 语法组织请求；不要直接把反斜线当作续行。',
        '密钥通过环境或凭据工具注入。调试日志只保留状态码、耗时和脱敏请求标识，不输出 Authorization。',
      ]),
      verify,
    ] },
  ]
}

export function advancedDocs(base: string): DocPage[] {
  const request = (path: string, body: unknown) => [{ label: 'cURL', code:
    'curl "' + base + path + '" \\\n  -H "Authorization: Bearer $SUB2API_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d \'' + JSON.stringify(body, null, 2) + '\'' }]
  return [
    { id: 'vision', category: '文本 API', title: '图片理解与多模态输入', description: '向支持视觉的模型发送文字与图片。', sections: [
      section('request', 'Chat Completions 图片输入', [
        '选用支持视觉输入的模型。下方 content 使用数组，同时包含 text 和 image_url。把示例图片 URL 换成你有权使用、模型服务能够访问的 HTTPS 图片。',
        '图片理解和图片生成是两种能力。能识图的模型不一定能生图；仅文本模型也不应接收此请求。',
      ], { code: request('/v1/chat/completions', { model: 'YOUR_MODEL_ID', messages: [{ role: 'user', content: [{ type: 'text', text: '请简要描述这张图片。' }, { type: 'image_url', image_url: { url: 'https://example.com/YOUR_IMAGE.png' } }] }] }) }),
      section('formats', '地址、格式与大小', [
        '本机文件路径不能作为公网 image_url。模型支持时可使用 data URL；编码后的体积会变大，仍受请求大小和上游格式限制。',
        'Responses、Messages 与 Gemini 的图片字段不同，不能把这段 content 原样套用到所有协议。先用小图验证，再增加分辨率或张数。',
      ]),
      section('errors', '常见失败', [
        '图片无法读取时，核对服务端可访问性、文件内容类型和链接有效期；带浏览器登录态的链接通常不能直接交给模型读取。',
        '图像大小、格式或模型能力错误应修正后重试；不要循环重复上传同一无效文件。',
      ]),
    ] },
    { id: 'structured-output', category: '文本 API', title: 'JSON 与结构化输出', description: '把格式要求变成可校验的应用数据。', sections: [
      section('json', '请求 JSON 输出', [
        '只有模型与分组支持相应格式时才使用 response_format。即使返回 JSON，应用仍应验证字段类型、必填项和业务范围。',
        '下面是 Chat Completions 的 JSON object 示例。明确要求模型返回 JSON；不要同时把模型不支持的 strict schema、温度等参数全加上。',
      ], { code: request('/v1/chat/completions', { model: 'YOUR_MODEL_ID', messages: [{ role: 'user', content: '请以 JSON 返回一个对象，包含 title 字符串和 tags 字符串数组，概括：今天学习 API 调用。' }], response_format: { type: 'json_object' } }) }),
      section('validation', '读取与恢复', [], { steps: [
        '读取模型文本前检查错误、拒绝及截断原因。',
        '解析 JSON，再用应用自己的 schema 校验；未通过时保留原始结果与错误。',
        '需要补生成时，只做有限次数修复请求；涉及订单、授权或账务的字段必须经业务校验再写入。',
      ] }),
      section('schema', '需要严格 schema 时', [
        '确认所选模型确实支持 JSON Schema，再按其协议配置。Chat Completions 的 response_format 与 Responses 的 text.format 不是同一个字段。',
        '结构化输出限制格式，不保证内容事实正确；不能因为解析成功就跳过权限和数据一致性检查。',
      ]),
    ] },
    { id: 'embeddings', category: '文本 API', title: 'Embeddings 与知识库', description: '把文本转换为向量，供检索系统使用。', sections: [
      section('request', '生成文本向量', [
        '本站 /v1/embeddings 路由用于支持该能力的 OpenAI 兼容分组。必须选择向量模型，不能把普通聊天模型直接填进去。',
        '响应中的 data 按 index 关联输入，embedding 为数值数组；先确认维度，再写入你的向量库。',
      ], { code: request('/v1/embeddings', { model: 'YOUR_EMBEDDING_MODEL_ID', input: ['第一段待检索文本', '第二段待检索文本'] }) }),
      section('pipeline', '最小知识库流程', [], { steps: [
        '清洗文档并按语义分段，保留原文来源和片段ID。',
        '用同一向量模型生成片段向量，存入向量库。',
        '提问时用同一模型和维度生成查询向量，检索相关片段。',
        '把检索片段及问题交给聊天模型回答，向量模型本身不生成最终回答。',
      ] }),
      section('changes', '更换模型前', [
        '不同模型或维度的向量不能混用。更换向量模型时先制定重建索引方案，验证后再切换查询。',
        'Dify、Cherry Studio 和 Open WebUI 的知识库通常还需单独选向量模型。聊天成功并不代表知识库配置已完成。',
      ]),
    ] },
    { id: 'voice', category: '图像与视频', title: 'Grok 语音接口边界', description: '区分本站语音转发路径与通用音频教程。', sections: [
      section('routes', '当前路径', [
        '语音入口只用于支持语音的 Grok 分组，并需对应上游能力。当前这些是网关接口，不代表创作中心已经提供语音操作界面。',
      ], { table: table(['用途', '本站路径'], [
        ['文本转语音', 'POST ' + base + '/v1/tts'],
        ['语音转文本', 'POST ' + base + '/v1/stt'],
        ['实时语音', 'WebSocket ' + base.replace(/^http/, 'ws') + '/v1/realtime'],
        ['自定义音色', base + '/v1/custom-voices'],
      ]) }),
      section('payload', '请求格式必须匹配上游协议', [
        'TTS、STT、音色与实时会话有不同的正文和媒体格式。使用对应的 xAI 语音参数及允许的模型/音色，不把 OpenAI /audio/speech 或 /audio/transcriptions 教程原样改域名后发送。',
        '实时会话需要客户端支持 WebSocket、音频编码、事件和认证；一个普通 HTTP POST 不是实时语音会话。',
      ]),
      section('check', '接入顺序', [
        '先确认分组和上游开放语音，再用短文本或小音频验证；核对实际计费后增加并发和时长。',
        '自定义音色仅使用你有权使用的声音素材。失败时保留状态码、请求标识和音频格式信息，避免将敏感音频或密钥直接发进工单。',
      ], { links: [link('模型与分组', 'models'), link('错误处理', 'errors')] }),
    ] },
  ]
}
