import { describe, expect, it } from 'vitest'

import enChannelMonitor from '../locales/en/channelMonitorV2'
import zhChannelMonitor from '../locales/zh/channelMonitorV2'
import enCommon from '../locales/en/common'
import zhCommon from '../locales/zh/common'

const cardKeys = [
  'cardView',
  'matrixView',
  'successRate',
  'healthScore',
  'avgTtft',
  'avgDuration',
  'timeline',
  'timelineMissing',
  'timelineAria',
  'multiplier'
] as const

const statusKeys = ['healthy', 'warning', 'critical', 'unknown'] as const

describe('channel monitor cards locale contract', () => {
  it.each([
    ['zh', zhChannelMonitor.channelMonitorV2],
    ['en', enChannelMonitor.channelMonitorV2]
  ] as const)('%s contains all card labels', (_locale, messages) => {
    for (const key of cardKeys) {
      expect(messages[key]).toEqual(expect.any(String))
    }
    expect(messages.multiplier).toContain('{value}')
    for (const key of statusKeys) {
      expect(messages.status[key]).toEqual(expect.any(String))
    }
  })

  it('contains localized header shortcut labels', () => {
    expect(zhCommon.nav.channelMonitorCards).toBe('渠道监控卡片')
    expect(enCommon.nav.channelMonitorCards).toBe('Channel Monitor Cards')
  })
})
