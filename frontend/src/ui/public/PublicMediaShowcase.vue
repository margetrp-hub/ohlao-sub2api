<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Clapperboard,
  FileClock,
  Image as ImageIcon,
  ImagePlus,
  Layers3,
  WandSparkles,
} from '@lucide/vue'
import { useAuthStore } from '@/stores/auth'
import PublicSiteLayout from './PublicSiteLayout.vue'
import './media-showcase.css'

const props = defineProps<{ kind: 'image' | 'video' }>()

const IMAGE_SAMPLE_SRC = '/media/ohlao-image-generation-sample-20260817.jpg'
const VIDEO_SAMPLE_SRC = '/media/ohlao-generative-media-grok-20260817.mp4'
const VIDEO_POSTER_SRC = '/media/ohlao-generative-media-grok-poster-20260824.jpg'

const { locale } = useI18n()
const auth = useAuthStore()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const playPreview = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
const isImage = computed(() => props.kind === 'image')
const startHref = computed(() =>
  auth.isAuthenticated ? (isImage.value ? '/studio' : '/studio?mode=video') : '/register',
)
const docsHref = computed(() =>
  isImage.value ? { path: '/docs', query: { page: 'image-generation' } } : { path: '/docs', query: { page: 'video-generation' } },
)
const siblingHref = computed(() => (isImage.value ? '/video' : '/image'))
const layoutLabel = computed(() => (isImage.value ? 'IMAGE · 02' : 'VIDEO · 03'))

const cards = computed(() =>
  isImage.value
    ? [
        {
          icon: WandSparkles,
          code: '01',
          title: isZh.value ? '文生图' : 'Text to image',
        },
        {
          icon: ImagePlus,
          code: '02',
          title: isZh.value ? '参考图' : 'Reference image',
        },
        {
          icon: Layers3,
          code: '03',
          title: isZh.value ? '局部编辑' : 'Local editing',
        },
      ]
    : [
        {
          icon: Clapperboard,
          code: '01',
          title: isZh.value ? '文生视频' : 'Text to video',
        },
        {
          icon: ImageIcon,
          code: '02',
          title: isZh.value ? '图生视频' : 'Image to video',
        },
        {
          icon: FileClock,
          code: '03',
          title: isZh.value ? '异步任务' : 'Async tasks',
        },
      ],
)
</script>

<template>
  <PublicSiteLayout :label="layoutLabel">
    <div class="oh-media-page" :class="isImage ? 'is-image' : 'is-video'">
      <section class="oh-media-hero" :class="isImage ? 'is-image' : 'is-video'">
        <!-- Video layout puts media frame on left -->
        <div v-if="!isImage" class="oh-media-frame">
          <video
            :src="VIDEO_SAMPLE_SRC"
            :poster="VIDEO_POSTER_SRC"
            :autoplay="playPreview"
            controls
            :aria-label="isZh ? '山间湖面短片示例' : 'Mountain lake video example'"
            muted
            loop
            playsinline
            preload="metadata"
          />
        </div>

        <div class="oh-media-copy">
          <p class="oh-media-kicker">{{ isImage ? '02  /  IMAGE' : '03  /  FILM' }}</p>
          <h1 v-if="isImage">
            <template v-if="isZh">把想法<br /><em>展开成画面。</em></template>
            <template v-else>Turn ideas<br /><em>into images.</em></template>
          </h1>
          <h1 v-else>
            <template v-if="isZh">让一帧画面<br /><em>开始运动。</em></template>
            <template v-else>Put every frame<br /><em>in motion.</em></template>
          </h1>
          <div class="oh-media-actions">
            <RouterLink class="oh-media-btn-primary" :to="startHref">
              {{
                isImage
                  ? isZh
                    ? '开始生成'
                    : 'Start Creating'
                  : auth.isAuthenticated
                    ? isZh
                      ? '开始生成视频'
                      : 'Generate Video'
                    : isZh
                      ? '开始接入'
                      : 'Start Building'
              }}
              <ArrowUpRight :size="16" />
            </RouterLink>
            <RouterLink class="oh-media-btn-secondary" :to="docsHref">
              <BookOpen :size="15" />
              {{ isZh ? '接口文档' : 'API Docs' }}
            </RouterLink>
            <RouterLink class="oh-media-back-link" to="/">
              <ArrowLeft :size="15" />
              {{ isZh ? '返回首页' : 'Home' }}
            </RouterLink>
          </div>

        </div>

        <!-- Image layout puts media frame on right -->
        <div v-if="isImage" class="oh-media-frame">
          <img
            :src="IMAGE_SAMPLE_SRC"
            :alt="isZh ? 'AI 生成的新加坡未来城市视觉' : 'AI generated futuristic Singapore cityscape'"
            loading="eager"
          />
        </div>
      </section>

      <section class="oh-media-toolkit">
        <div class="oh-media-bar">
          <div class="oh-media-bar-left">
            <span>{{ isImage ? 'CAPABILITIES' : 'WORKFLOW' }}</span>
            <strong>
              {{
                isImage
                  ? isZh
                    ? '生成工具箱'
                    : 'Image toolkit'
                  : isZh
                    ? '视频创作方式'
                    : 'Video tools'
              }}
            </strong>
          </div>

        </div>

        <div class="oh-media-grid">
          <article v-for="item in cards" :key="item.code" class="oh-media-card">
            <div class="oh-media-card-top">
              <span>{{ item.code }}</span>
              <component :is="item.icon" :size="22" />
            </div>
            <h2>{{ item.title }}</h2>
          </article>
        </div>
      </section>

      <div class="oh-media-switch-bar">

        <div class="oh-media-switch-links">
          <RouterLink to="/catalog" class="oh-media-switch-link">
            {{ isZh ? '模型与价格' : 'Models & pricing' }}
            <ArrowUpRight :size="14" />
          </RouterLink>
          <RouterLink :to="siblingHref" class="oh-media-switch-link">
            {{
              isImage
                ? isZh
                  ? '看视频示例'
                  : 'Watch a video'
                : isZh
                  ? '看生图示例'
                  : 'See an image'
            }}
            <ArrowUpRight :size="14" />
          </RouterLink>
        </div>
      </div>
    </div>
  </PublicSiteLayout>
</template>
