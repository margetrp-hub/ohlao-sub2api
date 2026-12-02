<template>
  <div class="model-token-bars" :aria-label="t('dashboard.tokens')">
    <ul v-if="models.length" class="model-token-columns">
      <li v-for="model in models" :key="model.model" class="model-token-column" :title="`${model.model}: ${model.total_tokens.toLocaleString()} tokens`">
        <strong class="model-token-value">{{ formatTokensK(model.total_tokens) }}</strong>
        <div class="model-token-track" aria-hidden="true">
          <span v-if="model.total_tokens > 0" class="model-token-fill" :style="{ height: `${Math.max(0, model.total_tokens) / maximum * 100}%` }" />
        </div>
        <span class="model-token-name">{{ model.model }}</span>
      </li>
    </ul>
    <p v-else class="model-token-empty">{{ t('dashboard.noDataAvailable') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ModelStat } from '@/types'
import { formatTokensK } from '@/utils/format'
const props = defineProps<{ models: ModelStat[] }>()
const { t } = useI18n()
const maximum = computed(() => Math.max(1, ...props.models.map(model => model.total_tokens)))
</script>

<style scoped>
.model-token-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(34px, 1fr));
  align-items: end;
  gap: 12px;
  margin: 0;
  padding: 6px 2px 2px;
  list-style: none;
}

.model-token-column {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.model-token-value {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11px;
  font-weight: 560;
  font-variant-numeric: tabular-nums;
  color: var(--text);
  white-space: nowrap;
}

.model-token-track {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  width: 18px;
  height: 92px;
  padding: 2px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-soft) 84%, transparent);
  border: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
  overflow: hidden;
}

.model-token-fill {
  position: relative;
  display: block;
  width: 100%;
  min-height: 8px;
  border-radius: 999px 999px 4px 4px;
  background: linear-gradient(
    180deg,
    var(--accent) 0%,
    color-mix(in srgb, var(--accent) 44%, var(--glow-secondary, transparent)) 100%
  );
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.45),
    0 2px 10px -2px color-mix(in srgb, var(--accent) 32%, transparent);
  transform-origin: bottom;
  animation: pearl-bar-float 3.4s ease-in-out infinite;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), filter 220ms ease;
}

.model-token-fill::after {
  content: '';
  position: absolute;
  inset: 2px 3px auto;
  height: 3px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.65);
}

.model-token-column:nth-child(2n) .model-token-fill {
  animation-delay: -0.9s;
}

.model-token-column:nth-child(3n) .model-token-fill {
  animation-delay: -1.7s;
}

.model-token-column:hover .model-token-fill {
  animation-play-state: paused;
  transform: translateY(-2px) scaleX(1.06);
  filter: brightness(1.08);
}

.model-token-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--muted);
  text-align: center;
}

.model-token-empty {
  margin: 0;
  padding: 20px 0;
  text-align: center;
  font-size: 12px;
  color: var(--muted);
}

@keyframes pearl-bar-float {
  0%, 100% {
    transform: translateY(0) scaleY(1);
  }
  50% {
    transform: translateY(-1.5px) scaleY(1.025);
  }
}

:global(:root[data-pearl-motion-paused='true']) .model-token-fill {
  animation-play-state: paused;
}

@media (prefers-reduced-motion: reduce) {
  .model-token-fill {
    animation: none;
    transition: none;
  }
  .model-token-column:hover .model-token-fill {
    transform: none;
  }
}
</style>
