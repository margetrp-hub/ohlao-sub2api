import { describe, expect, it } from 'vitest'
import { modelPlatformGroups } from '../modelPlatforms'
import type { ModelPlazaGroup, ModelPlazaResponse, PlazaModel } from '@/api/modelPlaza'

function model(name: string, platform: string): PlazaModel {
  return { name, platform, pricing: null, official_pricing: null }
}
function group(id: number, platform: string, models: PlazaModel[]): ModelPlazaGroup {
  return { id, name: `group-${id}`, description: '', platform, subscription_type: 'standard', rate_multiplier: .5, user_rate_multiplier: .25, peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1, is_exclusive: true, image_rate_independent: true, image_rate_multiplier: 1.7, video_rate_independent: false, video_rate_multiplier: 1, long_context_pricing_enabled: true, models }
}
const response = (groups: ModelPlazaGroup[]): ModelPlazaResponse => ({ description: '', groups })

describe('platform model directory', () => {
  it('splits mixed groups by declared model platform without changing group pricing or model references', () => {
    const first = model('alpha', 'openai'), second = model('beta', 'anthropic')
    const source = group(42, 'composite', [first, second])
    const directory = modelPlatformGroups(response([source]))
    expect(directory.map(item => item.key).sort()).toEqual(['anthropic', 'openai'])
    for (const item of directory) {
      expect(item.groups[0]).toEqual({ ...source, models: [item.key === 'openai' ? first : second] })
      expect(item.groups[0].models[0]).toBe(item.key === 'openai' ? first : second)
    }
    expect(source.models).toEqual([first, second])
  })

  it('counts a model once while retaining every available group offer', () => {
    const directory = modelPlatformGroups(response([group(1, 'openai', [model('alpha', '')]), group(2, 'openai', [model('alpha', 'openai')])]))
    expect(directory[0].modelCount).toBe(1)
    expect(directory[0].groups.map(item => item.id)).toEqual([1, 2])
  })

  it('keeps unknown declared platforms and only falls back when model platform is empty', () => {
    const directory = modelPlatformGroups(response([group(1, 'openai', [model('new-model', 'new-provider'), model('fallback', '')])]))
    expect(directory.map(item => item.key).sort()).toEqual(['new-provider', 'openai'])
    expect(directory.find(item => item.key === 'new-provider')?.label).toBe('new-provider')
  })

  it('searches actual models, platforms and groups and supports an empty response', () => {
    const source = response([group(42, 'openai', [model('alpha', ''), model('beta', '')])])
    expect(modelPlatformGroups(source, 'ALPHA')[0].groups[0].models.map(item => item.name)).toEqual(['alpha'])
    expect(modelPlatformGroups(source, 'group-42')[0].modelCount).toBe(2)
    expect(modelPlatformGroups(source, 'OpenAI')[0].modelCount).toBe(2)
    expect(modelPlatformGroups(source, 'none')).toEqual([])
    expect(modelPlatformGroups(null)).toEqual([])
  })
})
