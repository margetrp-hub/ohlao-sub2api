import { describe, expect, it } from 'vitest'
import { chapterStops } from '../useHomePaging'

describe('homepage chapter stops', () => {
  it('keeps every chapter on a short desktop, accounting for the sticky header', () => {
    expect(chapterStops([0, 586, 1222, 1808, 2394, 2980], 586, 2980)).toEqual([0, 586, 1222, 1808, 2394, 2980])
  })

  it('keeps the bottom of long chapters reachable in both directions', () => {
    const stops = chapterStops([0, 1087, 2175], 776, 2175)
    expect(stops).toEqual([0, 311, 1087, 1399, 2175])
    const veryTall = chapterStops([0, 2300], 500, 2400)
    expect(veryTall).toContain(1800)
    expect(veryTall.slice(1).every((y, i) => y - veryTall[i] <= 500)).toBe(true)
  })

  it('clamps an FAQ near the footer and merges rounding differences', () => {
    expect(chapterStops([-0.5, 824, 1360], 826, 1068)).toEqual([0, 824, 1068])
    expect(chapterStops([0, 660, 1320], 660, 1340)).toEqual([0, 660, 1340])
    expect(chapterStops([0], 660, 0)).toEqual([0])
  })
})
