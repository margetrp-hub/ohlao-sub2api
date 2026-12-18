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
    </header>
    <div class="chapter-pair">
      <RouterLink to="/image">
        <div class="chapter-frame"><img :src="imageSample" loading="lazy" decoding="async" :alt="zh ? '新加坡城市海报' : 'Singapore city poster'" /></div>
        <h3>{{ zh ? '图像生成' : 'Image generation' }}<ArrowUpRight /></h3>
      </RouterLink>
      <RouterLink to="/video">
        <div class="chapter-frame">
          <PublicHomeFilm src="/media/ohlao-generative-media-grok-20260817.mp4" poster="/media/ohlao-generative-media-grok-poster-20260824.jpg" />
        </div>
        <h3>{{ zh ? '视频生成' : 'Video generation' }}<ArrowUpRight /></h3>
      </RouterLink>
    </div>
  </section>

  <PublicGatewayOverview :zh="zh" />

  <section id="about" class="home-chapter home-about" aria-labelledby="about-title">
    <div class="about-story">
      <div>
        <p class="chapter-label">{{ zh ? '关于 OH LAO AI' : 'About OH LAO AI' }}</p>
        <h2 id="about-title">{{ zh ? '让每一位独立开发者，' : 'Frontier AI models' }}<br>{{ zh ? '都用得起顶级 ' : 'for every ' }}<em>{{ zh ? 'AI 模型。' : 'builder.' }}</em></h2>
      </div>
      <div id="pricing" class="chapter-pair">
        <RouterLink to="/catalog">
          <div class="chapter-frame"><PublicHomeFilm src="/media/ohlao-unified-stream-r69.mp4?v=20261217" poster="/media/ohlao-unified-stream-r69.webp?v=20261217" /></div>
          <h3>{{ zh ? '多模型统一接口' : 'Unified model API' }}<ArrowUpRight :size="17" /></h3>
        </RouterLink>
        <RouterLink to="/docs?page=quick-start">
          <div class="chapter-frame"><PublicHomeFilm src="/media/ohlao-unlimited-stream-r69.mp4?v=20261217" poster="/media/ohlao-unlimited-stream-r69.webp?v=20261217" /></div>
          <h3>{{ zh ? '按需扩容，弹性无忧' : 'Scale on demand' }}<ArrowUpRight :size="17" /></h3>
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
    <RouterLink class="oh-site-button freedom-action" :to="authenticated ? '/keys' : '/register'">{{ zh ? (authenticated ? '管理 API 密钥' : '开通 API 密钥') : (authenticated ? 'Manage API keys' : 'Create an API key') }}<ArrowUpRight :size="16" /></RouterLink>
  </section>
</template>
