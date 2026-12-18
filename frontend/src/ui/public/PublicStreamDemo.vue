<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowUpRight, CodeXml, Image, MessageCircle, Pause, Play, RotateCcw, Video } from '@lucide/vue'
import PublicCopy from './PublicCopy.vue'

const props = defineProps<{ zh: boolean; apiBase: string }>()
const demos = [
  { id: 'code', icon: CodeXml, title: ['AI 编程', 'Code'], link: '/docs?page=codex', cta: ['接入 Codex', 'Set up Codex'], prompt: ['用 Python 写一个流式对话，边生成边打印。', 'Write a Python script that prints the reply as it streams.'] },
  { id: 'chat', icon: MessageCircle, title: ['AI 对话', 'Chat'], link: '/docs?page=chat-completions', cta: ['对话接口', 'Chat API'], prompt: ['为什么流式回复看起来更快？用生活里的例子讲讲。', 'Why do streaming replies feel faster? Give me an everyday example.'] },
  { id: 'image', icon: Image, title: ['AI 生图', 'Image'], link: '/image', cta: ['探索生图', 'Explore images'], prompt: ['做一张复古新加坡海报，把地标画进 SINGAPORE 字母里。', 'Make a vintage poster with landmarks inside the letters of SINGAPORE.'] },
  { id: 'video', icon: Video, title: ['AI 视频', 'Video'], link: '/video', cta: ['探索视频', 'Explore video'], prompt: ['镜头缓慢推进，夕阳穿过山间石门，湖面泛起涟漪。', 'Push in slowly on a sunset through a stone arch above a rippling lake.'] },
] as const
export type DemoId = (typeof demos)[number]['id']
const emit = defineEmits<{ select: [id: DemoId] }>()
const selected = ref(0)
const current = computed(() => demos[selected.value])
const lang = computed(() => props.zh ? 0 : 1)
const prompt = computed(() => current.value.prompt[lang.value])
const code = computed(() => `import os
from openai import OpenAI
client = OpenAI(
    base_url=${JSON.stringify(props.apiBase + '/v1')},
    api_key=os.environ["SUB2API_API_KEY"],
)
stream = client.responses.create(
    model="YOUR_MODEL_ID",
    input="${props.zh ? '你好' : 'Hello'}", stream=True
)
for event in stream:
    if event.type == "response.output_text.delta":
        print(event.delta, end="", flush=True)`)
const answer = computed(() => props.zh
  ? '想象你在餐厅点了三道菜。\n\n普通回复要等厨房把三道菜全部做好，才一起端上桌。流式回复会先端上刚出锅的第一道菜，你可以边吃边等。\n\n做菜的总时间差不多，但你更早吃到了第一口。'
  : 'Imagine ordering three courses.\n\nA regular response waits until the kitchen has finished the entire meal. A stream brings out the starter as soon as it’s ready. You can eat while the main course cooks.\n\nThe kitchen takes about as long, but you get the first bite sooner.')
const filmSource = '/ohlao-home-assets/mountain-gate-20261218.mp4'
const poster = '/ohlao-home-assets/mountain-gate-20261218.webp'
const sample = '/media/ohlao-image-generation-sample-20260817.jpg'
const media = computed(() => current.value.id === 'image' || current.value.id === 'video')
const output = computed(() => current.value.id === 'code' ? code.value : answer.value)
const stage = ref<HTMLElement>()
const film = ref<HTMLVideoElement>()
const codeBox = ref<HTMLElement>()
const paused = ref(false)
const inView = ref(true)
const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
const elapsed = ref(0)
const typingTime = computed(() => Math.min(1750, prompt.value.length * (props.zh ? 58 : 24)))
const responseTime = computed(() => media.value ? 3000 : 4350)
const progress = computed(() => Math.max(0, Math.min(1, (elapsed.value - typingTime.value - 220) / responseTime.value)))
const done = computed(() => progress.value === 1)
const typing = computed(() => elapsed.value < typingTime.value)
const typed = computed(() => prompt.value.slice(0, Math.ceil(prompt.value.length * elapsed.value / typingTime.value)))
const streamed = computed(() => output.value.slice(0, Math.floor(progress.value * output.value.length)))
const lines = computed(() => streamed.value.split('\n').map(line => line.split(/("[^"]*"|\b(?:from|import|for|in|if|True|print|OpenAI)\b)/g)))
const steps = computed(() => current.value.id === 'image'
  ? (props.zh ? ['构建画面', '铺设光影', '细化建筑轮廓'] : ['Composing', 'Lighting the scene', 'Refining details'])
  : (props.zh ? ['生成首帧', '推进镜头', '渲染水面波纹'] : ['Creating keyframe', 'Moving the camera', 'Rendering ripples']))
const status = computed(() => {
  if (done.value) return props.zh ? '生成完成' : 'Complete'
  if (paused.value) return props.zh ? '已暂停' : 'Paused'
  if (typing.value) return props.zh ? '正在输入' : 'Typing'
  if (media.value) return steps.value[Math.floor(progress.value * 3)]
  return props.zh ? '正在生成' : 'Streaming'
})
let timer: number | undefined
let observer: IntersectionObserver | undefined
function syncPlayback() {
  clearInterval(timer)
  if (!inView.value || document.hidden) {
    film.value?.pause()
    return
  }
  if (!paused.value && !done.value) {
    timer = window.setInterval(() => {
      elapsed.value += 40
      if (done.value) clearInterval(timer)
    }, 40)
  }
}
function restart() {
  elapsed.value = reduced?.matches ? Infinity : 1
  paused.value = false
  syncPlayback()
}
function select(i: number) {
  if (selected.value !== i) emit('select', demos[i].id)
  selected.value = i
  restart()
}
watch(streamed, () => {
  const box = codeBox.value
  if (box && !paused.value && box.scrollHeight - box.clientHeight - box.scrollTop < 60) {
    box.scrollTop = box.scrollHeight
  }
}, { flush: 'post' })
watch(() => props.zh, restart)
onMounted(() => {
  observer = new IntersectionObserver(([entry]) => {
    inView.value = entry.isIntersecting
    syncPlayback()
  })
  observer.observe(stage.value!)
  document.addEventListener('visibilitychange', syncPlayback)
  reduced?.addEventListener('change', restart)
  restart()
})
onBeforeUnmount(() => {
  clearInterval(timer)
  observer?.disconnect()
  document.removeEventListener('visibilitychange', syncPlayback)
  reduced?.removeEventListener('change', restart)
})
</script>
<template>
  <div ref="stage" class="stream-demo" :data-demo="current.id" :data-done="done">
    <div class="demo-tabs" role="group" :aria-label="zh ? '选择演示' : 'Select demo'">
      <button v-for="(demo, i) in demos" :key="demo.id" type="button" :aria-pressed="selected === i" @click="select(i)">
        <component :is="demo.icon" :size="17" />{{ demo.title[lang] }}
      </button>
    </div>
    <div class="demo-panel">
      <div class="demo-prompt"><span aria-hidden="true">›</span><p :class="{ cursor: typing }">{{ typed }}</p></div>
      <div v-if="media" class="demo-media">
        <video v-if="current.id === 'video' && done" ref="film" :poster="poster" :src="filmSource" controls playsinline muted loop :autoplay="!reduced?.matches && !saveData" preload="metadata" :aria-label="prompt" />
        <img v-else :src="current.id === 'image' ? sample : poster" :alt="prompt" :style="{ filter: `blur(${(1-progress)*22}px)`, opacity: 0.16 + progress * 0.84 }" />
        <div v-if="!done" class="demo-progress"><span>{{ status }} · {{ Math.floor(progress * 100) }}%</span><progress :value="progress" max="1" /></div>
      </div>
      <div v-else-if="current.id === 'code'" ref="codeBox" class="demo-code">
        <div class="demo-file"><CodeXml :size="15" />stream.py <small>{{ zh ? '替换 YOUR_MODEL_ID 后运行' : 'Replace YOUR_MODEL_ID' }}</small><PublicCopy :label="zh ? '完整代码' : 'complete code'" :value="code" /></div>
        <pre :aria-busy="!done"><code><span v-for="(line,i) in lines" :key="i" class="demo-line" :class="{cursor: !typing && !done && i === lines.length-1}"><span v-for="(part,j) in line" :key="j" :class="{keyword: j%2, literal: part.startsWith('&quot;')}">{{ part }}</span></span></code></pre>
      </div>
      <div v-else class="demo-chat"><strong>OH LAO AI<span>.</span></strong><p :class="{ cursor: !done && !typing }">{{ streamed }}</p><PublicCopy v-if="done" :label="zh ? '回复' : 'reply'" :value="answer" /></div>
      <div class="demo-foot">
        <span role="status">{{ zh ? '模拟演示' : 'Demo' }} · {{ status }}</span>
        <button v-if="!done" type="button" :aria-label="paused ? (zh ? '继续演示' : 'Resume') : (zh ? '暂停演示' : 'Pause')" @click="paused = !paused; syncPlayback()"><Play v-if="paused" :size="15" /><Pause v-else :size="15" /></button>
        <button v-if="!reduced?.matches" type="button" @click="restart"><RotateCcw :size="14" />{{ zh ? '重播' : 'Replay' }}</button>
        <RouterLink :to="current.link">{{ current.cta[lang] }}<ArrowUpRight :size="15" /></RouterLink>
      </div>
    </div>
  </div>
</template>
