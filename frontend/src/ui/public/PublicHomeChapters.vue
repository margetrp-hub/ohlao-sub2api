<script setup lang="ts">
import { ArrowUpRight } from '@lucide/vue'
import PublicGatewayOverview from './PublicGatewayOverview.vue'
import PublicHomeFilm from './PublicHomeFilm.vue'
import './home-chapters.css'

defineProps<{ zh: boolean; authenticated: boolean }>()
const imageSample = '/media/ohlao-image-generation-sample-20260817.jpg'
const providers = [
  ['GPT', 'OpenAI'], ['Claude', 'Anthropic'], ['Gemini', 'Google'],
  ['Grok', 'xAI'], ['OHLAO', ''], ['DeepSeek', 'DeepSeek'],
  ['GLM', 'Zhipu AI'], ['Kimi', 'Moonshot'], ['Qwen', 'Alibaba'],
]
</script>

<template>
  <section id="media" class="home-chapter home-routes" aria-labelledby="media-title">
    <header>
      <div>
        <p class="chapter-label">{{ zh ? '生成影像' : 'Generative media' }}</p>
        <h2 id="media-title">{{ zh ? '两条路，' : 'Two routes. ' }}<em>{{ zh ? '一个入口。' : 'One entrance.' }}</em></h2>
      </div>
      <p>{{ zh ? '用文字描绘一座城市，或让镜头掠过湖面。' : 'Describe a city in words, or send the camera gliding over a lake.' }}</p>
    </header>
    <div class="chapter-pair">
      <RouterLink to="/image">
        <div class="chapter-frame"><img :src="imageSample" loading="lazy" decoding="async" :alt="zh ? '新加坡城市海报' : 'Singapore city poster'" /></div>
        <h3>{{ zh ? '图像生成' : 'Image generation' }}<ArrowUpRight /></h3>
        <p>{{ zh ? '输入描述、上传参考图，或在原图上继续修改。' : 'Start with a prompt, use a reference or edit an existing image.' }}</p>
      </RouterLink>
      <RouterLink to="/video">
        <div class="chapter-frame">
          <PublicHomeFilm src="/media/ohlao-generative-media-grok-20260817.mp4" poster="/media/ohlao-generative-media-grok-poster-20260824.jpg" />
        </div>
        <h3>{{ zh ? '视频生成' : 'Video generation' }}<ArrowUpRight /></h3>
        <p>{{ zh ? '给一帧画面加上动作和运镜，随时查看生成进度。' : 'Add movement and camera direction to a still, then track the render.' }}</p>
      </RouterLink>
    </div>
  </section>

  <PublicGatewayOverview :zh="zh" />

  <section id="about" class="home-chapter home-about" aria-labelledby="about-title">
    <div class="about-story">
      <div>
        <p class="chapter-label">{{ zh ? '关于 OH LAO AI' : 'About OH LAO AI' }}</p>
        <h2 id="about-title">{{ zh ? '让每一位独立开发者，' : 'Frontier AI models' }}<br>{{ zh ? '都用得起顶级 ' : 'for every ' }}<em>{{ zh ? 'AI 模型。' : 'builder.' }}</em></h2>
        <p>{{ zh ? '过去几年，我们见过太多好产品死在模型账单上。我们把模型路由、负载均衡和统一计费放在一起，让一个人的项目也能用上这些工具。' : 'We’ve seen promising projects stall when the first model bills arrive. We brought routing, load balancing and billing together so solo developers can use the same tools as large teams.' }}</p>
      </div>
      <div id="pricing" class="chapter-pair">
        <RouterLink to="/catalog">
          <div class="chapter-frame"><PublicHomeFilm src="/media/ohlao-unified-stream-r69.mp4?v=20261217" poster="/media/ohlao-unified-stream-r69.webp?v=20261217" /></div>
          <h3>{{ zh ? '多模型统一接口' : 'Unified model API' }}<ArrowUpRight :size="17" /></h3>
          <p>{{ zh ? '沿用熟悉的 SDK 和编程工具，用同一把密钥切换模型。' : 'Keep your SDK and coding tools. Switch models with one API key.' }}</p>
        </RouterLink>
        <RouterLink to="/docs?page=quick-start">
          <div class="chapter-frame"><PublicHomeFilm src="/media/ohlao-unlimited-stream-r69.mp4?v=20261217" poster="/media/ohlao-unlimited-stream-r69.webp?v=20261217" /></div>
          <h3>{{ zh ? '按需扩容，弹性无忧' : 'Scale on demand' }}<ArrowUpRight :size="17" /></h3>
          <p>{{ zh ? '从个人原型到产品上线，按项目需要调整用量和预算。' : 'Adjust usage and budgets as your prototype grows into a product.' }}</p>
        </RouterLink>
      </div>
    </div>
    <div class="chapter-frame model-orbit" aria-hidden="true">
      <PublicHomeFilm src="/media/ohlao-route-stream-r69.mp4?v=20261217" poster="/media/ohlao-route-stream-r69.webp?v=20261217" />
      <div class="orbit-names">
        <span v-for="[name, maker] in providers" :key="name">{{ name }}<small v-if="maker">{{ maker }}</small></span>
      </div>
      <small>Messages / Responses / v1beta / Chat</small>
    </div>
  </section>

  <section id="philosophy" class="home-chapter home-freedom" aria-labelledby="freedom-title">
    <header>
      <h2 id="freedom-title">{{ zh ? '模型' : 'Models' }} <em>×</em> {{ zh ? '自由' : 'Freedom' }}</h2>
      <p class="chapter-label">{{ zh ? '我们的哲学' : 'Our philosophy' }}</p>
    </header>
    <div class="chapter-pair">
      <div class="chapter-frame">
        <PublicHomeFilm src="/media/ohlao-philosophy-stream-r69.mp4?v=20261217" poster="/media/ohlao-philosophy-stream-r69.webp?v=20261217" />
        <span>Models × Freedom</span><p>{{ zh ? '一行配置，切换主流大模型' : 'Switch model families in one line' }}</p>
      </div>
      <RouterLink to="/catalog" class="chapter-frame">
        <PublicHomeFilm src="/media/ohlao-featured-stream-r69.mp4" poster="/media/ohlao-featured-stream-r69.webp" />
        <span>Open Access</span><p>{{ zh ? '探索模型与价格' : 'Explore models and pricing' }}<ArrowUpRight :size="19" /></p>
      </RouterLink>
    </div>
    <div class="freedom-copy">
      <div>
        <h3>{{ zh ? '选择你的模型' : 'Choose your model' }}</h3>
        <p>{{ zh ? '写代码用 Claude，处理长文档试试 Gemini。换个任务就换个模型，不用为每家厂商单独维护密钥。' : 'Try Claude for code or Gemini for long documents. Choose by task without managing separate keys for every provider.' }}</p>
      </div>
      <div>
        <h3>{{ zh ? '掌控你的用量' : 'Own your spend' }}</h3>
        <p>{{ zh ? '查看每次请求的输入、输出和缓存命中。账单有变化时，你能找到具体是哪次调用、哪个模型花了多少钱。' : 'See the input, output and cache hits for each request. Trace changes in your bill to a specific model and call.' }}</p>
      </div>
      <div>
        <h3>{{ zh ? '我们的哲学' : 'Our philosophy' }}</h3>
        <p>{{ zh ? 'AI 的能力不该被 API 配额和高昂成本挡在门外。每一位独立开发者，都应该拥有与大公司对等的 AI 工具。' : 'Every independent builder deserves the same AI tools as a large team, without prohibitive costs or quotas.' }}</p>
        <RouterLink :to="authenticated ? '/keys' : '/register'">{{ zh ? (authenticated ? '管理 API 密钥' : '开通 API 密钥') : (authenticated ? 'Manage API keys' : 'Create an API key') }}<ArrowUpRight :size="16" /></RouterLink>
      </div>
    </div>
  </section>
</template>
