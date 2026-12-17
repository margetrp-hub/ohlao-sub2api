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
const isImage = computed(() => props.kind === 'image')
const startHref = computed(() => (auth.isAuthenticated ? '/studio' : '/register'))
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
          text: isZh.value
            ? '用一句话指定主体、风格、光线和画面比例，原生直出高清成片。'
            : 'Describe the subject, style, lighting and aspect ratio in one prompt.',
        },
        {
          icon: ImagePlus,
          code: '02',
          title: isZh.value ? '参考图' : 'Reference image',
          text: isZh.value
            ? '保留构图和主体方向，把视觉参考自然带入新的生成画面。'
            : 'Carry composition and subject direction from a reference into a new image.',
        },
        {
          icon: Layers3,
          code: '03',
          title: isZh.value ? '局部编辑' : 'Local editing',
          text: isZh.value
            ? '替换、补全或重绘局部区域，让每次迭代都精确可控。'
            : 'Replace, extend or redraw selected regions while keeping the result controlled.',
        },
      ]
    : [
        {
          icon: Clapperboard,
          code: '01',
          title: isZh.value ? '文生视频' : 'Text to video',
          text: isZh.value
            ? '输入画面、镜头与运动描述，直接生成完整动态短片。'
            : 'Describe the scene, camera and motion to generate a complete short clip.',
        },
        {
          icon: ImageIcon,
          code: '02',
          title: isZh.value ? '图生视频' : 'Image to video',
          text: isZh.value
            ? '从参考图延展动作与运镜，稳健保持主体与画面风格。'
            : 'Extend motion and camera movement from a reference while preserving the subject.',
        },
        {
          icon: FileClock,
          code: '03',
          title: isZh.value ? '任务式生成' : 'Async tasks',
          text: isZh.value
            ? '提交、轮询、取回成片，全链路异步任务状态清晰可见。'
            : 'Submit, track and retrieve results through a clear asynchronous workflow.',
        },
      ],
)
</script>

<template>
  <PublicSiteLayout :label="layoutLabel">
    <div class="oh-media-page" :class="isImage ? 'is-image' : 'is-video'">
      <section class="oh-media-hero" :class="isImage ? 'is-image' : 'is-video'">
        <span class="oh-media-route-num" aria-hidden="true">{{ isImage ? '01' : '02' }}</span>

        <!-- Video layout puts media frame on left -->
        <div v-if="!isImage" class="oh-media-frame">
          <video
            :src="VIDEO_SAMPLE_SRC"
            :poster="VIDEO_POSTER_SRC"
            autoplay
            muted
            loop
            playsinline
            preload="metadata"
          />
          <div class="oh-media-video-grid" aria-hidden="true" />
          <span class="oh-media-stamp">VIDEO<br />GENERATION<br /><b>RUNNING</b></span>
          <span class="oh-media-caption">TEXT / IMAGE <b>→</b> MOTION / STORY</span>
        </div>

        <div class="oh-media-copy">
          <p class="oh-media-kicker">{{ isImage ? 'TEXT / IMAGE / EDIT' : 'TEXT / IMAGE / MOTION' }}</p>
          <h1 v-if="isImage">
            <template v-if="isZh">把想法<br /><em>展开成画面。</em></template>
            <template v-else>Turn ideas<br /><em>into images.</em></template>
          </h1>
          <h1 v-else>
            <template v-if="isZh">让一帧画面<br /><em>开始运动。</em></template>
            <template v-else>Put every frame<br /><em>in motion.</em></template>
          </h1>
          <p class="oh-media-intro">
            <template v-if="isImage">
              {{
                isZh
                  ? '一张参考图，一句描述，或者一块需要修正的区域。统一端点直出高清画面，让生成能力直接进入你的工作流。'
                  : 'Start with a reference, a prompt or a region that needs correction. Bring generation directly into your workflow.'
              }}
            </template>
            <template v-else>
              {{
                isZh
                  ? '从描述到镜头，从静止到叙事。统一入口处理生成任务，模型路线与异步任务状态清楚分开。'
                  : 'Move from prompt to shot and from still image to story. Keep model routes and task states clear in one workflow.'
              }}
            </template>
          </p>

          <div class="oh-media-actions">
            <RouterLink class="oh-media-btn-primary" :to="startHref">
              {{
                isImage
                  ? isZh
                    ? '开始生成'
                    : 'Start Creating'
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
            <a class="oh-media-back-link" href="/">
              <ArrowLeft :size="15" />
              {{ isZh ? '返回首页' : 'Home' }}
            </a>
          </div>

          <div class="oh-media-meta">
            <template v-if="isImage">
              <span>OUTPUT</span>
              <strong>STILL / 01</strong>
              <span>ENDPOINT</span>
              <strong>/v1/images/generations</strong>
              <span>STATUS</span>
              <strong class="is-live">READY</strong>
            </template>
            <template v-else>
              <span>ROUTES</span>
              <strong>GROK / VEO / KLING</strong>
              <span>QUEUE</span>
              <strong class="is-live">ASYNC READY</strong>
            </template>
          </div>
        </div>

        <!-- Image layout puts media frame on right -->
        <div v-if="isImage" class="oh-media-frame">
          <img
            :src="IMAGE_SAMPLE_SRC"
            :alt="isZh ? 'AI 生成的新加坡未来城市视觉' : 'AI generated futuristic Singapore cityscape'"
            loading="eager"
          />
          <span class="oh-media-stamp">IMAGE<br />GENERATION<br /><b>READY</b></span>
          <span class="oh-media-caption">SINGAPORE / FUTURE CITY / 2048</span>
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
                    ? '一段视频，三步完成'
                    : 'Three steps to a finished clip'
              }}
            </strong>
          </div>
          <small>{{ isImage ? '3 MODES / 1 API' : 'ASYNC / TRACKABLE' }}</small>
        </div>

        <div class="oh-media-grid">
          <article v-for="item in cards" :key="item.code" class="oh-media-card">
            <div class="oh-media-card-top">
              <span>{{ item.code }}</span>
              <component :is="item.icon" :size="22" />
            </div>
            <h2>{{ item.title }}</h2>
            <p>{{ item.text }}</p>
            <span class="oh-media-card-state">READY / {{ item.code }}</span>
          </article>
        </div>
      </section>

      <div class="oh-media-switch-bar">
        <span class="oh-media-switch-note">GENERATIVE MEDIA · {{ isImage ? 'ROUTE 01 / IMAGE' : 'ROUTE 02 / VIDEO' }}</span>
        <div class="oh-media-switch-links">
          <RouterLink to="/catalog" class="oh-media-switch-link">
            {{ isZh ? '浏览模型广场与实时倍率' : 'Browse Model Plaza' }}
            <ArrowUpRight :size="14" />
          </RouterLink>
          <RouterLink :to="siblingHref" class="oh-media-switch-link">
            {{
              isImage
                ? isZh
                  ? '下一条路线：AI 视频'
                  : 'Next Route: AI Video'
                : isZh
                  ? '上一条路线：AI 生图'
                  : 'Previous Route: AI Image'
            }}
            <ArrowUpRight :size="14" />
          </RouterLink>
        </div>
      </div>
    </div>
  </PublicSiteLayout>
</template>
