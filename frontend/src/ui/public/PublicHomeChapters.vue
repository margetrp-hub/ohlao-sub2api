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
        <p class="chapter-label"><span class="chapter-no" aria-hidden="true">03</span>{{ zh ? '生成影像' : 'Generative media' }}</p>
        <h2 id="media-title">{{ zh ? '写下画面，' : 'Write the scene. ' }}<em>{{ zh ? '再让它动起来。' : 'Set it in motion.' }}</em></h2>
      </div>
      <p>{{ zh ? '用一张海报定下城市的色调，或用一段短片讲完湖边的黄昏。先看样片，再去创作。' : 'Find a palette for a city poster or direct a sunset by the lake. Start with a sample, then make your own.' }}</p>
    </header>
    <div class="chapter-pair">
      <RouterLink to="/image">
        <div class="chapter-frame"><img :src="imageSample" loading="lazy" decoding="async" :alt="zh ? '新加坡城市海报' : 'Singapore city poster'" /></div>
        <h3>{{ zh ? '图像生成' : 'Image generation' }}<ArrowUpRight /></h3>
        <p>{{ zh ? '描述构图，上传参考图，再对原图做局部调整。' : 'Start with a prompt, use a reference or edit an existing image.' }}</p>
      </RouterLink>
      <RouterLink to="/video">
        <div class="chapter-frame">
          <PublicHomeFilm src="/media/ohlao-generative-media-grok-20260817.mp4" poster="/media/ohlao-generative-media-grok-poster-20260824.jpg" />
        </div>
        <h3>{{ zh ? '视频生成' : 'Video generation' }}<ArrowUpRight /></h3>
        <p>{{ zh ? '设定镜头的方向与节奏，提交后随时查看生成进度。' : 'Add movement and camera direction to a still, then track the render.' }}</p>
      </RouterLink>
    </div>
  </section>

  <PublicGatewayOverview :zh="zh" />

  <section id="about" class="home-chapter home-about" aria-labelledby="about-title">
    <div class="about-story">
      <div>
        <p class="chapter-label"><span class="chapter-no" aria-hidden="true">05</span>{{ zh ? '关于 OH LAO AI' : 'About OH LAO AI' }}</p>
        <h2 id="about-title">{{ zh ? '一个人做产品，' : 'Build solo.' }}<br>{{ zh ? '也该有' : 'Keep your ' }}<em>{{ zh ? '选择权。' : 'options open.' }}</em></h2>
        <p>{{ zh ? '做原型时，你想知道哪款模型更懂需求。第一批用户来了，你开始关心回复有多快、一次对话要花多少钱。这些问题，正是我们做 OH LAO AI 的起点。' : 'At first you want to know which model understands the brief. When the first users arrive, speed and cost per conversation matter too. We built OH LAO AI around those questions.' }}</p>
      </div>
      <div id="pricing" class="chapter-pair">
        <RouterLink to="/catalog">
          <div class="chapter-frame"><PublicHomeFilm src="/media/ohlao-unified-stream-r69.mp4?v=20261217" poster="/media/ohlao-unified-stream-r69.webp?v=20261217" /></div>
          <h3>{{ zh ? '原型阶段 · 比模型' : 'Prototype · Compare' }}<ArrowUpRight :size="17" /></h3>
          <p>{{ zh ? '挑一段真实需求，比较不同模型给出的方案和报价。' : 'Take a real brief and compare model responses and pricing.' }}</p>
        </RouterLink>
        <RouterLink to="/docs?page=quick-start">
          <div class="chapter-frame"><PublicHomeFilm src="/media/ohlao-unlimited-stream-r69.mp4?v=20261217" poster="/media/ohlao-unlimited-stream-r69.webp?v=20261217" /></div>
          <h3>{{ zh ? '准备上线 · 验证接入' : 'Launch · Integrate' }}<ArrowUpRight :size="17" /></h3>
          <p>{{ zh ? '用项目里的 SDK 跑通第一条请求，确认返回格式和用量。' : 'Send a first request from your SDK and check the response and usage.' }}</p>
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
      <p class="chapter-label"><span class="chapter-no" aria-hidden="true">06</span>{{ zh ? '我们的哲学' : 'Our philosophy' }}</p>
    </header>
    <div class="chapter-pair">
      <div class="chapter-frame">
        <PublicHomeFilm src="/media/ohlao-philosophy-stream-r69.mp4?v=20261217" poster="/media/ohlao-philosophy-stream-r69.webp?v=20261217" />
        <span>Models × Freedom</span><p>{{ zh ? '在熟悉的工具里，选择适合任务的模型' : 'Choose a model for the task in your own tools' }}</p>
      </div>
      <RouterLink to="/catalog" class="chapter-frame">
        <PublicHomeFilm src="/media/ohlao-featured-stream-r69.mp4" poster="/media/ohlao-featured-stream-r69.webp" />
        <span>Open Access</span><p>{{ zh ? '探索模型与价格' : 'Explore models and pricing' }}<ArrowUpRight :size="19" /></p>
      </RouterLink>
    </div>
    <div class="freedom-copy">
      <div>
        <h3>{{ zh ? '按任务选模型' : 'Choose by task' }}</h3>
        <p>{{ zh ? '今天要改一段代码，明天要读一份长文档。用自己的任务试一遍，再决定把它交给哪个模型。' : 'A code change and a long document call for different skills. Try each model on your own work before choosing.' }}</p>
      </div>
      <div>
        <h3>{{ zh ? '按项目管用量' : 'Budget by project' }}</h3>
        <p>{{ zh ? '给原型和正式服务分配不同的密钥。用量有变化时，按密钥查到具体是哪条请求。' : 'Use separate keys for prototypes and production. Filter by key to trace a change in spend to a single request.' }}</p>
      </div>
      <div>
        <h3>{{ zh ? '给下一个想法留余地' : 'Room to experiment' }}</h3>
        <p>{{ zh ? '我们希望，哪怕只有一个周末、一个人，你也能把脑海里的想法做出来，交到第一个用户手里。' : 'Even if it’s just you and a free weekend, you should be able to get an idea into the hands of its first user.' }}</p>
        <RouterLink :to="authenticated ? '/keys' : '/register'">{{ zh ? (authenticated ? '管理 API 密钥' : '开通 API 密钥') : (authenticated ? 'Manage API keys' : 'Create an API key') }}<ArrowUpRight :size="16" /></RouterLink>
      </div>
    </div>
  </section>
</template>
