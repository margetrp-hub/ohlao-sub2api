<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'

const open = defineModel<boolean>('open', { default: false })
const { locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))

const sections = computed(() =>
  isZh.value
    ? [
        {
          title: '全局指令与效率',
          items: [
            { keys: ['Ctrl / ⌘', 'K'], desc: '打开快捷命令面板（搜页面、动作、模型报价）' },
            { keys: ['/'], desc: '聚焦当前页面的主搜索框' },
            { keys: ['Ctrl / ⌘', 'Z'], desc: '撤销最近一次可撤销操作（5 秒内）' },
            { keys: ['?'], desc: '打开 / 关闭本快捷键速查表' },
            { keys: ['Esc'], desc: '关闭弹窗、面板或清空搜索框' },
          ],
        },
        {
          title: '直达导航弦键（先按 G 再按目标键）',
          items: [
            { keys: ['G', 'D'], desc: '工作台 / 仪表盘' },
            { keys: ['G', 'K'], desc: 'API 密钥管理' },
            { keys: ['G', 'U'], desc: '使用记录' },
            { keys: ['G', 'M'], desc: '模型广场' },
            { keys: ['G', 'S'], desc: '渠道健康监控' },
            { keys: ['G', 'P'], desc: '充值 / 订阅' },
            { keys: ['G', 'O'], desc: '订单列表' },
            { keys: ['G', 'R'], desc: '兑换码中心' },
          ],
        },
      ]
    : [
        {
          title: 'Global Commands',
          items: [
            { keys: ['Ctrl / ⌘', 'K'], desc: 'Open command palette (pages, actions, quotes)' },
            { keys: ['/'], desc: 'Focus primary search input on current page' },
            { keys: ['Ctrl / ⌘', 'Z'], desc: 'Undo the latest undoable action' },
            { keys: ['?'], desc: 'Toggle keyboard shortcuts help' },
            { keys: ['Esc'], desc: 'Close overlay or clear focused search' },
          ],
        },
        {
          title: 'Go-To Chords (Press G then key)',
          items: [
            { keys: ['G', 'D'], desc: 'Dashboard' },
            { keys: ['G', 'K'], desc: 'API Keys' },
            { keys: ['G', 'U'], desc: 'Usage Logs' },
            { keys: ['G', 'M'], desc: 'Model Plaza' },
            { keys: ['G', 'S'], desc: 'Channel Status' },
            { keys: ['G', 'P'], desc: 'Purchase / Top Up' },
            { keys: ['G', 'O'], desc: 'Orders' },
            { keys: ['G', 'R'], desc: 'Redeem Code' },
          ],
        },
      ],
)
</script>

<template>
  <BaseDialog
    :show="open"
    :title="isZh ? '键盘快捷键速查' : 'Keyboard Shortcuts'"
    :subtitle="isZh ? '全站支持键盘优先导航，输入框聚焦时自动静默避免误触' : 'Keyboard-first navigation, automatically paused while typing in inputs'"
    width="normal"
    :close-on-click-outside="true"
    @close="open = false"
  >
    <div class="pearl-shortcuts-grid">
      <section v-for="section in sections" :key="section.title" class="pearl-shortcuts-group">
        <h3>{{ section.title }}</h3>
        <ul>
          <li v-for="item in section.items" :key="item.desc">
            <span>{{ item.desc }}</span>
            <span class="pearl-shortcuts-keys">
              <kbd v-for="k in item.keys" :key="k">{{ k }}</kbd>
            </span>
          </li>
        </ul>
      </section>
    </div>
  </BaseDialog>
</template>

<style scoped>
.pearl-shortcuts-grid {
  display: grid;
  gap: 18px;
}
.pearl-shortcuts-group h3 {
  margin: 0 0 10px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--muted);
}
.pearl-shortcuts-group ul {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.pearl-shortcuts-group li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 10px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--surface-soft);
  font-size: 13px;
  color: var(--text);
}
.pearl-shortcuts-keys {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
}
.pearl-shortcuts-keys kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  font-weight: 550;
  box-shadow: 0 1px 0 var(--border);
}
</style>
