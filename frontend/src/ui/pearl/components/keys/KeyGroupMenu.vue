<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, Check, ChevronRight, GitBranch, Layers, LoaderCircle, Sparkles } from '@lucide/vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { useAppStore } from '@/stores/app'
import { formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import { formatGroupRateDelta, formatGroupRateValue } from '@/utils/group-rate-signals'
import PearlGroupBadge from './PearlGroupBadge.vue'
import { ACTIVITY_PLATFORM_KEY, DOMESTIC_PLATFORM_KEY, availablePlatforms, groupsForPlatform, type KeyGroupOption } from './groupOptions'

const { t } = useI18n()

const props = defineProps<{ open: boolean; groups: KeyGroupOption[]; currentId: number | null; busy?: boolean; error?: string; loading?: boolean; automatic?: boolean }>()
const emit = defineEmits<{ 'update:open': [open: boolean]; select: [groupId: number, platform: string]; retry: []; automatic: [] }>()
let forwardFocus = false
function configureAutomatic() {
  if (props.busy) return
  forwardFocus = true
  emit('update:open', false)
  emit('automatic')
}
function onCloseAutoFocus(event: Event) {
  if (forwardFocus) event.preventDefault()
  forwardFocus = false
}
const selectedPlatform = ref<string | null>(null)
const appStore = useAppStore()
function peakLabel(option: KeyGroupOption) {
  return formatPeakRateWindow({ peak_rate_enabled: option.peakRateEnabled, peak_start: option.peakStart, peak_end: option.peakEnd, peak_rate_multiplier: option.peakRateMultiplier }, serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset))
}
const platforms = computed(() => availablePlatforms(props.groups))
const selectedMeta = computed(() => platforms.value.find(platform => platform.key === selectedPlatform.value))
const options = computed(() => groupsForPlatform(props.groups, selectedPlatform.value))
watch(() => props.open, open => { if (open) selectedPlatform.value = null })
function goBack() { selectedPlatform.value = null }
</script>

<template>
  <PopoverRoot :open="open" @update:open="emit('update:open', $event)">
    <PopoverTrigger as-child><slot /></PopoverTrigger>
    <PopoverPortal>
      <PopoverContent class="pearl-group-menu" side="bottom" align="start" :side-offset="7" :collision-padding="12" aria-label="切换密钥分组" @close-auto-focus="onCloseAutoFocus">
        <header>
          <button v-if="selectedPlatform" type="button" :disabled="busy" aria-label="返回平台" @click="goBack"><ArrowLeft :size="15" /></button>
          <span>{{ selectedMeta?.label || '选择平台' }}</span>
          <small v-if="selectedMeta">{{ selectedMeta.count }} 个分组</small>
          <button type="button" class="group-auto-entry" :data-active="automatic || undefined" :disabled="busy" aria-label="配置自动分组" @click="configureAutomatic"><GitBranch :size="14" />自动<Check v-if="automatic" :size="12" /></button>
        </header>
        <div v-if="loading" class="menu-message" role="status"><LoaderCircle class="animate-spin" :size="16" />正在加载分组</div>
        <template v-else>
          <div v-if="!selectedPlatform" class="platform-list">
            <button v-for="platform in platforms" :key="platform.key" type="button" :disabled="busy" @click="selectedPlatform = platform.key">
              <span class="platform-mark" :style="{ color: platform.color }">
                <Sparkles v-if="platform.key === ACTIVITY_PLATFORM_KEY" :size="15" />
                <Layers v-else-if="platform.key === DOMESTIC_PLATFORM_KEY" :size="15" />
                <PlatformIcon v-else :platform="platform.iconPlatform" size="md" />
              </span>
              <span>{{ platform.label }}</span><small>{{ platform.count }}</small><ChevronRight :size="14" />
            </button>
          </div>
          <template v-else>
            <div class="group-list">
              <button v-for="option in options" :key="option.value" type="button" :disabled="busy" :aria-pressed="option.value === currentId" @click="emit('select', option.value, option.platform)">
                <span class="group-option-heading"><PearlGroupBadge :group-id="option.value" :name="option.label" :platform="option.platform" :rate="option.rate" :user-rate="option.userRate" /><Check v-if="option.value === currentId" :size="14" /></span>
                <span v-if="option.isNew || option.recentRateChange" class="group-option-signals">
                  <span v-if="option.isNew" class="group-option-signal group-option-signal--new" :title="t('common.newGroupTooltip')">{{ t('common.newGroupBadge') }}</span>
                  <span
                    v-if="option.recentRateChange"
                    class="group-option-signal"
                    :class="option.recentRateChange.direction === 'down' ? 'group-option-signal--down' : 'group-option-signal--up'"
                    :title="t('common.rateChangeTooltip', { prev: formatGroupRateValue(option.recentRateChange.previous_rate) })"
                  >
                    {{ formatGroupRateDelta(option.recentRateChange) }}
                  </span>
                </span>
                <span v-if="option.description" class="group-option-description">{{ option.description }}</span>
                <span v-if="option.peakRateEnabled && option.peakStart && option.peakEnd" class="group-option-peak">{{ peakLabel(option) }}</span>
                <span v-if="(option.imageRateIndependent && (option.imageRateMultiplier ?? 0) > 0) || (option.videoRateIndependent && (option.videoRateMultiplier ?? 0) > 0)" class="group-option-media">
                  <template v-if="option.imageRateIndependent && (option.imageRateMultiplier ?? 0) > 0">生图 {{ option.imageRateMultiplier }}x</template>
                  <template v-if="option.imageRateIndependent && (option.imageRateMultiplier ?? 0) > 0 && option.videoRateIndependent && (option.videoRateMultiplier ?? 0) > 0"> · </template>
                  <template v-if="option.videoRateIndependent && (option.videoRateMultiplier ?? 0) > 0">视频 {{ option.videoRateMultiplier }}x</template>
                </span>
              </button>
              <p v-if="!options.length" class="menu-message">暂无可用分组</p>
            </div>
          </template>
          <p v-if="!platforms.length && !error" class="menu-message">暂无可用分组</p>
        </template>
        <footer v-if="busy || error" aria-live="polite">
          <span v-if="busy" role="status"><LoaderCircle class="animate-spin" :size="14" />正在保存…</span>
          <template v-else><p role="alert">{{ error }}</p><button v-if="!groups.length" type="button" @click="emit('retry')">重新加载</button></template>
        </footer>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style>
.pearl-group-menu{z-index:100000030;width:340px;max-width:calc(100vw - 24px);max-height:var(--reka-popover-content-available-height);overflow:auto;border:1px solid var(--border,#dde3e6);border-radius:12px;background:var(--surface,#fff);color:var(--text,#34434a);box-shadow:0 10px 40px #24353c20;outline:none;transform-origin:var(--reka-popover-content-transform-origin);animation:pearl-group-menu-in 140ms ease-out}
.dark .pearl-group-menu{background:var(--surface,#20282d);border-color:var(--border,#38444b);color:var(--text,#dbe5e8)}
@keyframes pearl-group-menu-in{from{opacity:0;transform:translateY(-3px) scale(.985)}to{opacity:1;transform:none}}@media(prefers-reduced-motion:reduce){.pearl-group-menu{animation:none}}
</style>

<style scoped>
.group-auto-entry{margin-left:auto;display:inline-flex;align-items:center;gap:5px;min-height:29px;padding:5px 8px;border:1px solid var(--border);border-radius:8px;color:var(--muted);font-size:12.5px;font-weight:500}header>.group-auto-entry{display:inline-flex;padding:5px 8px}.group-auto-entry[data-active='true']{color:var(--accent);background:var(--accent-soft)}
.group-option-description{font-size:12.5px;line-height:1.6;color:var(--muted);white-space:pre-line;overflow-wrap:anywhere}.group-option-signals{display:flex;flex-wrap:wrap;align-items:center;gap:5px}.group-option-signal{display:inline-flex;align-items:center;padding:1px 6px;border-radius:9999px;font-size:10.5px;font-weight:600;line-height:1.4;font-variant-numeric:tabular-nums}.group-option-signal--new{background:var(--accent-soft);color:var(--accent)}.group-option-signal--up{background:color-mix(in srgb,var(--danger) 12%,transparent);color:var(--danger)}.group-option-signal--down{background:color-mix(in srgb,var(--success) 13%,transparent);color:var(--success)}.group-option-peak{width:fit-content;font-size:12px;line-height:1.5;color:var(--warning,#a77018);font-variant-numeric:tabular-nums}.group-option-media{width:fit-content;font-size:12px;line-height:1.5;color:var(--accent,#4b7b8c);font-variant-numeric:tabular-nums}
header{display:flex;align-items:center;gap:8px;padding:12px 13px;border-bottom:1px solid var(--border,#edf0f1);font-size:12px;font-weight:600}header>small{margin-left:auto;color:var(--muted,#849098);font-weight:400}header>button{display:grid;place-items:center;padding:3px;border-radius:5px}.platform-list{padding:6px}.platform-list>button{display:flex;align-items:center;gap:10px;width:100%;padding:9px;border-radius:7px;text-align:left;font-size:12px}.platform-list small{margin-left:auto;color:var(--muted,#88949a)}.platform-mark{display:grid;place-items:center;width:27px;height:27px;border:1px solid var(--border,#e5e9eb);border-radius:7px}.platform-list>button:hover,.group-list>button:hover,header>button:hover{background:var(--surface-soft,#f4f6f7)}.group-list{padding:6px;max-height:310px;overflow:auto}.group-list>button{display:grid;gap:6px;width:100%;padding:10px 8px;border-radius:7px;text-align:left}.group-option-heading{display:flex;align-items:center;justify-content:space-between;gap:9px}.group-option-heading :deep(.pearl-group-badge){max-width:calc(100% - 20px)}.group-list :deep(.flex-1){min-width:0}.group-list :deep(p){white-space:normal;overflow-wrap:anywhere}.menu-message{display:flex;align-items:center;justify-content:center;gap:8px;padding:20px 12px;font-size:12px;color:var(--muted,#839198)}footer{padding:10px 13px;border-top:1px solid var(--border,#edf0f1);font-size:12.5px;color:var(--danger,#a64444)}footer span{display:flex;align-items:center;gap:7px;color:var(--accent,#648881)}footer button{text-decoration:underline;margin-top:5px}button:focus-visible{outline:2px solid var(--accent,#8aaea8);outline-offset:-2px}button:disabled{cursor:wait;opacity:.6}
</style>
