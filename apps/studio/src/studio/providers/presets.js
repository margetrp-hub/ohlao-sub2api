export const QUICK_PROVIDER_PRESETS = Object.freeze([
  Object.freeze({
    id: 'openai',
    labelKey: 'presets.openai',
    fallbackLabel: 'OpenAI 官方',
    providerId: 'official-openai',
    defaultName: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    imageGenerationModel: 'gpt-image-2',
    imageEditModel: 'gpt-image-2',
    requiresCustomEndpoint: false
  }),
  Object.freeze({
    id: 'gemini',
    labelKey: 'presets.gemini',
    fallbackLabel: 'Google Gemini',
    providerId: 'gemini-compatible',
    defaultName: 'Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    imageGenerationModel: 'gemini-3.1-flash-image',
    imageEditModel: 'gemini-3.1-flash-image',
    requiresCustomEndpoint: false
  }),
  Object.freeze({
    id: 'xai',
    labelKey: 'presets.xai',
    fallbackLabel: 'xAI Grok',
    providerId: 'xai-compatible',
    defaultName: 'xAI Grok',
    baseUrl: 'https://api.x.ai/v1',
    imageGenerationModel: 'grok-imagine-image',
    imageEditModel: 'grok-imagine-image',
    requiresCustomEndpoint: false
  }),
  Object.freeze({
    id: 'openrouter',
    labelKey: 'presets.openrouter',
    fallbackLabel: 'OpenRouter',
    providerId: 'openai-compatible',
    defaultName: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    imageGenerationModel: 'google/gemini-2.5-flash-image-preview',
    imageEditModel: 'google/gemini-2.5-flash-image-preview',
    requiresCustomEndpoint: false
  }),
  Object.freeze({
    id: 'newapi',
    labelKey: 'presets.newapi',
    fallbackLabel: 'NewAPI / 聚合站',
    providerId: 'newapi-compatible',
    defaultName: 'NewAPI',
    baseUrl: '',
    imageGenerationModel: 'gpt-image-2',
    imageEditModel: 'gpt-image-2',
    requiresCustomEndpoint: true
  }),
  Object.freeze({
    id: 'sub2api',
    labelKey: 'presets.sub2api',
    fallbackLabel: 'Sub2API',
    providerId: 'sub2api-compatible',
    defaultName: 'Sub2API',
    baseUrl: '',
    imageGenerationModel: 'gpt-image-2',
    imageEditModel: 'gpt-image-2',
    requiresCustomEndpoint: true
  }),
  Object.freeze({
    id: 'custom',
    labelKey: 'presets.custom',
    fallbackLabel: '自定义兼容接口',
    providerId: 'openai-compatible',
    defaultName: 'Custom API',
    baseUrl: '',
    imageGenerationModel: 'gpt-image-2',
    imageEditModel: 'gpt-image-2',
    requiresCustomEndpoint: true
  })
]);

export const STARTER_PROMPT_PRESETS = Object.freeze([
  Object.freeze({
    id: 'product',
    titleKey: 'presets.starterProductTitle',
    fallbackTitle: '极简产品静物',
    promptKey: 'presets.starterProductPrompt',
    fallbackPrompt: '磨砂陶瓷香薰瓶置于浅灰石材桌面，清晨窗边柔和侧光，自然投影，干净留白构图，高质感商业静物摄影'
  }),
  Object.freeze({
    id: 'street',
    titleKey: 'presets.starterStreetTitle',
    fallbackTitle: '雨夜电影街景',
    promptKey: 'presets.starterStreetPrompt',
    fallbackPrompt: '雨后的城市巷口夜景，湿润柏油路面反射暖色店招与青色霓虹，35mm 电影胶片质感，景深柔和，16:9'
  }),
  Object.freeze({
    id: 'watercolor',
    titleKey: 'presets.starterWatercolorTitle',
    fallbackTitle: '温柔水彩插画',
    promptKey: 'presets.starterWatercolorPrompt',
    fallbackPrompt: '阳光洒满的玻璃花房与橘猫，水彩手绘绘本风格，细腻纸张纹理，柔和鼠尾草绿与奶油白色调，温暖治愈'
  }),
  Object.freeze({
    id: 'brand-logo',
    titleKey: 'presets.starterLogoTitle',
    fallbackTitle: '极简品牌 VI',
    promptKey: 'presets.starterLogoPrompt',
    fallbackPrompt: '深炭黑棉质名片、奶白信笺与手提袋平铺在洞石表面，统一压印烫金几何抽象徽标 Logo，清晨自然光影，瑞士极简商业摄影'
  }),
  Object.freeze({
    id: 'xhs-cover',
    titleKey: 'presets.starterCoverTitle',
    fallbackTitle: '杂志风封面',
    promptKey: 'presets.starterCoverPrompt',
    fallbackPrompt: '3:4 竖版生活方式封面俯拍：橡木桌面咖啡杯、翻开的亚麻笔记本与尤加利叶光影，上方 1/3 留出纯净奶油色标题留白区'
  }),
  Object.freeze({
    id: 'exploded-3c',
    titleKey: 'presets.starterExplodedTitle',
    fallbackTitle: '3C 爆炸拆解',
    promptKey: 'presets.starterExplodedPrompt',
    fallbackPrompt: '旗舰钛金属降噪耳机沿对角线悬浮爆炸视图：阳极氧化铝耳罩、芯片 PCB 与紫铜声学振膜精密悬浮，深石墨棚拍轮廓光'
  }),
  Object.freeze({
    id: 'guofeng-art',
    titleKey: 'presets.starterGuofengTitle',
    fallbackTitle: '国风青绿山水',
    promptKey: 'presets.starterGuofengPrompt',
    fallbackPrompt: '宋画青绿山水意境长卷海报：石青石绿矿物质颜料层峦叠嶂，云雾缭绕间一叶扁舟，宣纸肌理微烫金点缀，上方大片留白'
  }),
  Object.freeze({
    id: 'wabi-sabi',
    titleKey: 'presets.starterInteriorTitle',
    fallbackTitle: '侘寂光影室内',
    promptKey: 'presets.starterInteriorPrompt',
    fallbackPrompt: '日式北欧侘寂风客厅建筑摄影：温润微水泥墙面、奶白羊羔绒沙发与胡桃木茶几，午后百叶窗投下利落金色几何光影'
  }),
  Object.freeze({
    id: 'chibi-stickers',
    titleKey: 'presets.starterStickerTitle',
    fallbackTitle: '表情包九宫格',
    promptKey: 'presets.starterStickerPrompt',
    fallbackPrompt: '3x3 九宫格 3D 粘土潮玩风橘色柴犬表情包设定图：同一角色 9 种可爱情绪动作（挥手、点赞、喝奶茶、加班、困倦），纯净米白底色'
  })
]);
