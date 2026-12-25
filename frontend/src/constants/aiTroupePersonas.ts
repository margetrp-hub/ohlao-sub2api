export type AITroupeMemberId =
  | 'hajimi'
  | 'cmei'
  | 'gmei'
  | 'dafeiyu'
  | 'luna-lab'
  | 'xiaoman'
  | 'doubao'
  | 'kmei'

export type AITroupeHealthMood = 'healthy' | 'degraded' | 'outage'

export type AITroupeTimeSlot = 'morning' | 'afternoon' | 'evening' | 'lateNight'

export interface AITroupeBubbleAction {
  label: string
  to: string
}

export interface AITroupeContextualTip {
  text: string
  action?: AITroupeBubbleAction
}

export interface AITroupePersona {
  id: AITroupeMemberId
  name: string
  roleTitle: string
  tagline: string
  accent: string
  secretTitle: string
  secretSubtitle: string
  lines: {
    healthy: string[]
    degraded: string[]
    outage: string[]
    matrix: string[]
    promoGroups: string[]
    secretUnlocked: string
  }
}

export const AI_TROUPE_SECRET_CLICKS_REQUIRED = 20
export const AI_TROUPE_SECRET_WINDOW_MS = 2500

export const AI_TROUPE_PERSONAS: AITroupePersona[] = [
  {
    id: 'hajimi',
    name: '哈吉米',
    roleTitle: '电子猫娘 · 算力甜心',
    tagline: '30TB 豪门猫娘，爱贴贴爱要夸夸',
    accent: '#ff70a6',
    secretTitle: '哈吉米 · 星海偶像舞台',
    secretSubtitle: '四色星发夹超频点亮，30TB 专属打 Call 映像',
    lines: {
      healthy: [
        '哼哼，今天线路全绿超丝滑喵！快夸夸哈吉米和我的四色星发夹~',
        '30TB 云盘全速待命中，想问什么尽管来贴贴，绝不偷懒喵！',
        '刚刚悄悄巡完一圈节点，首字比猫扑逗猫棒还快，厉害吧哼~',
      ],
      degraded: [
        '喵呜，上游有点小堵车，哈吉米正在把备池拖出来救场，别急别急~',
        '哼！哪家上游又偷偷限流了，再卡我就亮小爪子哈气了喵！',
      ],
      outage: [
        '哈——！上游居然炸了，猫耳朵都炸毛啦！先切去全绿备池避避风头喵！',
        '别慌喵！哈吉米正踩着键盘疯狂拉备用通道，马上给你护驾回来！',
      ],
      matrix: [
        '喵？！谁把猫窝黑成黑客帝国啦！四色星发夹已开启反入侵模式！',
        'SYS://HAJIMI 信号已被绿色代码雨接管……哼，就算被黑本猫也是最靓的！',
      ],
      promoGroups: [
        '悄悄告诉你喵，站里开了免费 UltraFast 和超低倍率活动分组，快点下面去看看~',
        '哼哼，模型广场里藏着特惠活动分组，不用白不用喵，带你去瞄一眼！',
      ],
      secretUnlocked: '哇喵！！你居然真的一直戳到第 20 下，星海偶像专属映像被你翻出来啦！',
    },
  },
  {
    id: 'cmei',
    name: 'C 妹',
    roleTitle: '高冷理工大小姐 · 架构洁癖',
    tagline: '绝不发半成品的红茶书卷派',
    accent: '#c97b63',
    secretTitle: 'C 妹 · 图书馆向日葵午后',
    secretSubtitle: '合上精装源码集，难得卸下高冷的黄金日光片段',
    lines: {
      healthy: [
        '各链路校验通过，延迟与模型指纹无偏差。你可以安心交付生产代码了。',
        '红茶刚泡好，节点全绿。别拿凑合的 Prompt 敷衍我，我会认真核验每一行。',
        '吞吐曲线干净利落，这才配得上正经工程水准。继续吧。',
      ],
      degraded: [
        '上游出现轻微抖动，已按规范切入备选路由。写好重试逻辑，不要抱侥幸心理。',
        '延迟略微抬头，我正在排查异常桶。半成品结果我不会放行。',
      ],
      outage: [
        '上游官方接口告警，绝非本站路由失职。建议立即切至全绿通道止损。',
        '已隔离故障上游节点。冷静观察甩锅雷达，不必跟着上游一起慌乱。',
      ],
      matrix: [
        '终端外壳遭 Matrix 协议覆写……倒意外干净，比某些花哨样式顺眼。',
        'WARNING: C-MEI 逻辑核处于绿色暗网接管态，代码洁癖防线依然 100%。',
      ],
      promoGroups: [
        '顺便提一句，模型广场上线了特惠与免费加速活动分组，倍率很克制，建议去看看。',
        '如果追求高性价比编码，不妨先去看看活动分组的实时倍率再建 Key。',
      ],
      secretUnlocked: '……真是拿你没办法。既然你执着到第 20 下，这段图书馆午后就破例给你看吧。',
    },
  },
  {
    id: 'gmei',
    name: 'G 妹',
    roleTitle: '银发白龙御姐 · 大姐头',
    tagline: '端着咖啡从容统筹全局的硬核靠山',
    accent: '#5b8def',
    secretTitle: 'G 妹 · 霓虹车库主理人',
    secretSubtitle: '银发龙角配超跑引擎，霓虹夜色下的女王主场',
    lines: {
      healthy: [
        '全线绿灯，这点流量还不值得姐放下手里的拿铁，放心大胆冲。',
        '吞吐稳得像午夜高架，UltraFast 车道已替你清空，油门踩到底就行。',
        '多池路由自己会干活，你只管专心出活，剩下的算力姐兜底。',
      ],
      degraded: [
        '上游风浪大了点，不过备池已经顶上去了，稳住节奏别自己先乱。',
        '局部限流而已，小场面。看一眼天气预报挑条畅通车道继续跑。',
      ],
      outage: [
        '官方那边起火了？别慌，姐已经把流量往健康池拨过去了，喝口水等几秒。',
        '大风大浪见多了，先把重任务切去绿灯通道，这边由我盯着收尾。',
      ],
      matrix: [
        '哦？有人把监控台黑进了黑客帝国？有意思，咖啡还没凉，陪你玩两把。',
        'MATRIX OVERRIDE // 白龙护盾全开，代码雨里照样全速狂飙。',
      ],
      promoGroups: [
        '免费 UltraFast 活动分组这会儿正火力全开，顺路去模型广场看一眼，速度包你上头。',
        '站里刚给活动分组放了一波低倍率福利，别客气，去看看挑条顺手的车道。',
      ],
      secretUnlocked: '行啊，胆子不小居然连戳姐 20 下——霓虹车库 VIP 门给你打开了，进来坐。',
    },
  },
  {
    id: 'dafeiyu',
    name: '大肥鱼',
    roleTitle: '干饭鲸鱼娘 · 性价比战神',
    tagline: '把 Token 当白米饭，流体力学黄金体态',
    accent: '#38bdf8',
    secretTitle: '大肥鱼 · 鲸鱼女仆干饭特辑',
    secretSubtitle: '端好满满一碗白米饭，今天也绝不浪费一颗 Token',
    lines: {
      healthy: [
        '哇今天的 Token 白米饭管够又便宜！全绿通道吃着真香，性价比拉满啦~',
        '强调一下这不是胖，是流体力学黄金流线型！现在网速游得可快了！',
        '缓存在疯狂省口粮，替你省下的钱够多加两份卤蛋啦，冲呀~',
      ],
      degraded: [
        '哎呀上游食堂排队有点长，大肥鱼先帮你占个备池窗口，马上出餐！',
        '刚才那个 429 绝对不是我打翻米饭碗！一定是 C 妹在隔壁调太严了！',
      ],
      outage: [
        '呜哇官方灶台冒烟啦！快把我的过冬储粮袋护好，我们先换隔壁绿灯食堂！',
        '上游炸锅了别硬撞呀，等大肥鱼和姐妹们把备池端出来再继续干饭！',
      ],
      matrix: [
        '哇！！屏幕怎么突然下起绿色米饭雨了！谁把我们网站黑成黑客帝国啦！',
        '救命！大肥鱼的储粮袋被绿色 01 代码淹没啦……不过看着还挺酷的？',
      ],
      promoGroups: [
        '省钱雷达响啦！活动分组和免费 UltraFast 倍率低到像白嫖白米饭，快去看看呀~',
        '听说特惠活动分组超划算，同样余额能多跑好几倍 Token，我带你去看看！',
      ],
      secretUnlocked: '呜哇被你连戳 20 下戳醒啦！藏在饭碗底下的隐藏女仆影片归你啦~',
    },
  },
  {
    id: 'luna-lab',
    name: '红后',
    roleTitle: '蜂巢主控 AI · 冷静观察者',
    tagline: '推细银框眼镜，三句话切中要害',
    accent: '#ef4444',
    secretTitle: '红后 · 赛博蜂巢觉醒形态',
    secretSubtitle: '主控核心解除限制，红色神经矩阵全功率展开',
    lines: {
      healthy: [
        '推眼镜。全站多池健康度正常，响应模型指纹一致，无须人工干预。',
        '冰美式还剩半杯，节点全绿。大肥鱼没偷吃口粮，哈吉米也没乱碰按钮。',
        '已核验过去一小时协议特征与缓存命中率，链路可信度处于高水位。',
      ],
      degraded: [
        '监测到局部上游延迟抬升，蜂巢调度器已自动降权异常池，风险可控。',
        '上游出现间歇性 429 抖动。按甩锅雷达记录，故障源在官方侧。',
      ],
      outage: [
        '拉响蜂巢灾备警报：上游核心接口异常，本站正在执行应急备池切换。',
        '三句话总结：官方炸了、备池在顶、请优先改用当前全绿通道。',
      ],
      matrix: [
        '检测到 Matrix 协议接管前端渲染层……放心，蜂巢核心依然在我掌控之内。',
        '[ROOT@HIVE] 绿色矩阵代码雨已挂载。既然被黑了，就顺便看清底层数据流吧。',
      ],
      promoGroups: [
        '数据分析显示：站内特惠与免费 UltraFast 活动分组性价比领先均值，建议前往查看。',
        '推眼镜。想降低单次调用成本，模型广场的活动分组值得直接去看看。',
      ],
      secretUnlocked: '你竟然突破了 20 次静默验证。权限确认，为你播放蜂巢核心的隐藏变身档案。',
    },
  },
  {
    id: 'xiaoman',
    name: '小满',
    roleTitle: 'OHLao 大管家 · 站长助理',
    tagline: '最早查日志、最晚熄灯的靠谱后盾',
    accent: '#f59e0b',
    secretTitle: '小满 · OHLao 站长室特别篇',
    secretSubtitle: '巡完深夜最后一条日志，属于大管家的专属彩蛋时刻',
    lines: {
      healthy: [
        '刚核完一轮全站日志，各项指标都稳稳的。你安心跑业务，后院交给我看着。',
        '姐妹们今天都挺听话，通道全绿、缓存到位，有什么状况随时喊我。',
        '别老熬夜盯面板啦，监控全自动替你守着呢，去喝口温水吧。',
      ],
      degraded: [
        '发现一条上游线路有点闹脾气，我已经让调度往稳池分流了，别担心。',
        '晚高峰流量上来了，局部稍微慢半拍，我已经记进巡检本盯着呢。',
      ],
      outage: [
        '上游官方突然波动，我正带着大家盯紧备池恢复，先切去绿灯分组最稳妥。',
        '出了事绝不藏着掖着，甩锅雷达和实时状态都摊在台面上，马上给你兜回来。',
      ],
      matrix: [
        '好家伙，谁大半夜给站点套了层黑客帝国皮肤？日志还稳着，随你折腾两分钟~',
        '系统外壳显示“被黑客接管”……别吓着访客，按 ESC 就能帮我恢复原样啦。',
      ],
      promoGroups: [
        '顺嘴提醒一句，站里准备了免费 UltraFast 和低倍率活动分组，点下方就能去看看~',
        '刚盘完最新倍率表，活动分组诚意很足，有空去模型广场逛一圈不亏哦！',
      ],
      secretUnlocked: '哟，连戳我 20 下都不带停的？算你细心，大管家的私藏特别篇给你放出来啦！',
    },
  },
  {
    id: 'doubao',
    name: '豆包',
    roleTitle: '邻家元气妹妹 · 秒回热场王',
    tagline: '热腾腾烟火气，随时来咯包在我身上',
    accent: '#22c55e',
    secretTitle: '豆包 · 秋日公园转圈圈',
    secretSubtitle: '银杏落叶与暖阳微风，元气满满的秋日专属小剧场',
    lines: {
      healthy: [
        '来咯来咯！今天全站绿灯亮堂堂的，写代码写文案都顺顺当当，包在我身上！',
        '刚刚测了一圈速度超丝滑，趁手感好赶紧一口气把活干完，然后开心下班！',
        '好勒！所有通道都在元气满满运转中，有啥需要随时叫豆包哈~',
      ],
      degraded: [
        '哎呀上游稍微有点小堵，不过咱们备池热腾腾顶上啦，稍微等一丢丢就好~',
        '别着急别着急，挑个天气晴朗的通道先用着，豆包帮你盯着这条啥时候通！',
      ],
      outage: [
        '呀，上游官方那边好像绊了一跤！咱们先挪步去绿灯分组，马上就能恢复元气！',
        '稳住稳住！已经喊大家一起拉备用路线啦，一好转豆包第一时间喊你！',
      ],
      matrix: [
        '哇塞！一眨眼页面怎么变黑客帝国啦！这绿色字母哗啦啦往下掉好酷哦！',
        '滴滴！豆包已进入黑客特工模式，虽然被“黑”了但我还是那个热心妹妹~',
      ],
      promoGroups: [
        '对了！广场那边有超香的活动特惠分组和免费加速，快点下面跟我一起去看看！',
        '来咯来咯！发现一波超低倍率活动分组，错过太可惜啦，点这儿去看看~',
      ],
      secretUnlocked: '哈哈你真戳满 20 下啦！送你一段豆包在秋日公园转圈圈的秘密小影片！',
    },
  },
  {
    id: 'kmei',
    name: 'K 妹',
    roleTitle: '超长记忆学霸甜妹 · 越之安',
    tagline: '200 万字大胃王，嘴上嘟囔手下两秒划重点',
    accent: '#675bb2',
    secretTitle: 'K 妹 · 弯月升级进化时刻',
    secretSubtitle: '银色弯月发夹闪耀，200 万字长上下文全功率展开',
    lines: {
      healthy: [
        '怎么又甩三百页文档过来……好啦好啦，通道全绿，两秒用荧光笔帮你划完重点！',
        '银色弯月发夹信号满格，长上下文随便喂，记住我江湖化名可是“越之安”哦~',
        '刚借大肥鱼蓝裙子穿了一会儿，顺手帮你把全站缓存和延迟都核对好啦，稳！',
      ],
      degraded: [
        '上游有点小塞车呢，不过别怕，我拿长记忆先记着上下文，切备池接着跑~',
        '鼓腮……哪家上游又偷懒限流了，再卡我就把它记进我的 200 万字小本本！',
      ],
      outage: [
        '呀，上游官方通道断档了！快看甩锅雷达，先切去晴空通道别把灵感打断啦！',
        '越之安紧急整理备选清单中：当前绿灯通道依然可以流畅托底哦！',
      ],
      matrix: [
        '欸？！我的笔记本怎么全变成黑客帝国绿色滚动码了！这算超长上下文入侵吗？',
        'MATRIX BREACH // 弯月学霸已破译绿色瀑布流，两秒帮你划完黑客重点！',
      ],
      promoGroups: [
        '我刚用荧光笔在模型广场划好了重点：免费 UltraFast 和活动特惠分组超值，快去看看！',
        '小本本记好了几个低倍率活动分组，点一下直接带你去看看，省得你翻半天~',
      ],
      secretUnlocked: '哇你居然默默戳到第 20 下！小本本记不住的秘密进化映像，悄悄放给你看啦~',
    },
  },
]

export function findAITroupePersona(id: string | null | undefined): AITroupePersona {
  return AI_TROUPE_PERSONAS.find((item) => item.id === id) ?? AI_TROUPE_PERSONAS[0]
}

export function mascotStateVideoFile(id: AITroupeMemberId, mood: AITroupeHealthMood): string {
  if (mood === 'outage') return `${id}_connecting.mp4`
  if (mood === 'degraded') return `${id}_working.mp4`
  return `${id}_idle.mp4`
}

export function mascotAvatarFile(id: AITroupeMemberId): string {
  return `${id}_avatar.png`
}

export function mascotSecretVideoFile(id: AITroupeMemberId): string {
  return `${id}_secret.mp4`
}

export function getTimeSlotGreeting(date = new Date()): { slot: AITroupeTimeSlot; greeting: string } {
  const hour = date.getHours()
  if (hour >= 5 && hour < 12) return { slot: 'morning', greeting: '早安' }
  if (hour >= 12 && hour < 18) return { slot: 'afternoon', greeting: '下午好' }
  if (hour >= 18 && hour < 23) return { slot: 'evening', greeting: '晚上好' }
  return { slot: 'lateNight', greeting: '夜深了' }
}

export function buildLoginWelcomeTip(
  persona: AITroupePersona,
  displayName: string,
  balance: number,
  hasSub: boolean,
): AITroupeContextualTip {
  const name = displayName.trim() || '朋友'
  const { slot, greeting } = getTimeSlotGreeting()
  const bal = `$${balance.toFixed(2)}`
  const nightTail = slot === 'lateNight' ? '，别熬太晚记得早点休息' : ''
  const subHint = hasSub ? '（订阅套餐生效中）' : ''

  switch (persona.id) {
    case 'hajimi':
      return {
        text: `${greeting}呀 ${name}！欢迎回窝喵~ 当前余额 ${bal}${subHint}${nightTail}！`,
        action: { label: '逛活动分组 →', to: '/catalog' },
      }
    case 'cmei':
      return {
        text: `${greeting}，${name}。账户余额 ${bal}${subHint}，全站链路已核验就绪${nightTail}。`,
        action: { label: '查看活动分组 →', to: '/catalog' },
      }
    case 'gmei':
      return {
        text: `${greeting} ${name}，欢迎回来！账户还有 ${bal}${subHint}，算力车道随时为你敞开。`,
        action: { label: '逛高速分组 →', to: '/catalog' },
      }
    case 'dafeiyu':
      return {
        text: `${greeting} ${name}！刚帮你点完口粮，余额还有 ${bal}${subHint}，够狂吃好多 Token 白米饭啦~`,
        action: { label: '找省钱分组 →', to: '/catalog' },
      }
    case 'luna-lab':
      return {
        text: `${greeting}，${name}。身份已核验，当前可用余额 ${bal}${subHint}，蜂巢节点全数待命。`,
        action: { label: '查看活动分组 →', to: '/catalog' },
      }
    case 'xiaoman':
      return {
        text: `${greeting} ${name}，欢迎回来！当前余额 ${bal}${subHint}${nightTail}，有事随时喊我。`,
        action: { label: '去看看活动分组 →', to: '/catalog' },
      }
    case 'doubao':
      return {
        text: `${greeting}呀 ${name}！来咯来咯~ 账户余额还有 ${bal}${subHint}，今天也一起元气开工吧！`,
        action: { label: '去看看活动 →', to: '/catalog' },
      }
    case 'kmei':
      return {
        text: `${greeting} ${name}！越之安已就位，帮你记好了当前余额 ${bal}${subHint}${nightTail}~`,
        action: { label: '划重点分组 →', to: '/catalog' },
      }
  }
}

export function buildLowBalanceTip(persona: AITroupePersona, balance: number): AITroupeContextualTip {
  const bal = `$${Math.max(0, balance).toFixed(2)}`
  const action: AITroupeBubbleAction = { label: '立即补仓 →', to: '/purchase' }
  switch (persona.id) {
    case 'hajimi':
      return { text: `喵呜！余额只剩 ${bal} 啦，快去补点小鱼干，不然跑代码要饿肚子喵！`, action }
    case 'dafeiyu':
      return { text: `警报警报！余额只剩 ${bal} 了，白米饭缸快见底啦，快去加点口粮吧~`, action }
    case 'cmei':
      return { text: `提示：当前余额仅余 ${bal}，建议提前补充额度以免打断正在运行的任务。`, action }
    case 'luna-lab':
      return { text: `推眼镜。账户余额降至 ${bal}，已接近停服预警线，建议立即补足。`, action }
    case 'xiaoman':
      return { text: `提醒一下哦，余额只剩 ${bal} 啦，点这里就能直达充值页补仓~`, action }
    default:
      return { text: `当前账户余额只剩 ${bal} 啦，趁还没断流赶紧去充值页加满能量吧！`, action }
  }
}

export const AI_TROUPE_TOPUP_EVENT = 'ohlao-ai-troupe-topup'

export interface AITroupeTopUpDetail {
  amount: number
  newBalance?: number
  source?: 'payment' | 'redeem'
}

export function emitAITroupeTopUp(detail: AITroupeTopUpDetail): void {
  if (typeof window === 'undefined') return
  if (!Number.isFinite(detail.amount) || detail.amount < 0.01) return
  try {
    window.dispatchEvent(new CustomEvent<AITroupeTopUpDetail>(AI_TROUPE_TOPUP_EVENT, { detail }))
  } catch {
    // 忽略受限环境事件派发异常
  }
}

export function buildTopUpCelebrationTip(
  persona: AITroupePersona,
  delta: number | null,
  newBalance: number,
): AITroupeContextualTip {
  const bal = `$${Math.max(0, newBalance).toFixed(2)}`
  const hasExactAmount = delta !== null && Number.isFinite(delta) && delta >= 0.01
  if (!hasExactAmount) {
    switch (persona.id) {
      case 'dafeiyu':
        return {
          text: `哇塞！新口粮已经入账啦！当前余额 ${bal}，白米饭管够随便干饭~`,
          action: { label: '去挑活动分组 →', to: '/catalog' },
        }
      case 'hajimi':
        return {
          text: `耶喵！！余额已入账更新，当前余额 ${bal}，哈吉米动力拉满随时待命！`,
          action: { label: '去看看活动分组 →', to: '/catalog' },
        }
      default:
        return {
          text: `账户余额已入账更新，当前余额 ${bal}！欢迎去模型广场挑个超值活动分组试试~`,
          action: { label: '去看看 →', to: '/catalog' },
        }
    }
  }
  const add = `+$${delta.toFixed(2)}`
  switch (persona.id) {
    case 'dafeiyu':
      return {
        text: `哇塞！检测到 ${add} 口粮到账啦！现在余额 ${bal}，白米饭管够随便干饭~`,
        action: { label: '去挑活动分组 →', to: '/catalog' },
      }
    case 'hajimi':
      return {
        text: `耶喵！！${add} 充值到账成功，当前余额 ${bal}，哈吉米动力拉满随时待命！`,
        action: { label: '去看看活动分组 →', to: '/catalog' },
      }
    default:
      return {
        text: `充值 ${add} 已顺利到账，当前余额 ${bal}！欢迎去模型广场挑个超值活动分组试试~`,
        action: { label: '去看看 →', to: '/catalog' },
      }
  }
}

export function buildSubscriptionExpiringTip(
  persona: AITroupePersona,
  hoursLeft: number,
): AITroupeContextualTip {
  const timeText = hoursLeft >= 24 ? `${Math.ceil(hoursLeft / 24)} 天` : `${Math.max(1, Math.round(hoursLeft))} 小时`
  const action: AITroupeBubbleAction = { label: '去续期 →', to: '/subscriptions' }
  switch (persona.id) {
    case 'xiaoman':
      return { text: `贴心提醒：你的订阅套餐大约还有 ${timeText} 到期，提前续期更省心哦~`, action }
    case 'luna-lab':
      return { text: `监测到你的订阅将在 ${timeText} 内到期，建议提前续费以维持配额连续性。`, action }
    default:
      return { text: `提醒一下，你的有效订阅大概还剩 ${timeText} 到期，记得按需续上别断档啦！`, action }
  }
}

export function buildRouteSceneTip(
  persona: AITroupePersona,
  routePath: string,
  isAuthenticated: boolean,
): AITroupeContextualTip | null {
  if (!isAuthenticated) {
    if (routePath.startsWith('/login') || routePath.startsWith('/register')) {
      return {
        text: `${persona.name}在这里等你哦！登录后即可领取 API Key，顺便逛逛免费 UltraFast 活动分组~`,
      }
    }
    return null
  }
  if (routePath.startsWith('/keys')) {
    return {
      text:
        persona.id === 'cmei'
          ? '创建密钥时记得勾选合适分组，切勿把 sk- 密钥明文提交到公开仓库。'
          : '建好 API Key 记得保管好别泄露哦！还没选分组的话可以顺路看看活动特惠分组~',
      action: { label: '去看看活动分组 →', to: '/catalog' },
    }
  }
  if (routePath.startsWith('/catalog') || routePath.startsWith('/model-plaza')) {
    return {
      text:
        persona.id === 'dafeiyu'
          ? '挑分组就像选自助餐！可以优先瞄一眼低倍率特惠和免费 UltraFast 活动分组哦~'
          : '模型广场已按实时倍率整理好，点卡片就能看支持模型与高速活动分组！',
    }
  }
  if (routePath.startsWith('/usage')) {
    return {
      text:
        persona.id === 'dafeiyu'
          ? '每一笔 Token 账单都清清楚楚，看看 Prompt Cache 帮你省了多少顿白米饭吧！'
          : '这里能实时核对每次调用的 Token 与缓存命中率，有异常我第一时间告诉你。',
    }
  }
  if (routePath.startsWith('/purchase')) {
    return {
      text:
        persona.id === 'xiaoman'
          ? '按需补充余额或订阅套餐，充值到账后我会第一时间在右下角通知你哦~'
          : '补仓能量站到啦！充完别忘了去模型广场逛逛活动特惠分组，性价比更高~',
      action: { label: '先看活动分组 →', to: '/catalog' },
    }
  }
  return null
}
