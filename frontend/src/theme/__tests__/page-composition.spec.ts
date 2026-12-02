import { describe, expect, it } from 'vitest'
import router from '../../router/index.ts?raw'
import { pageFamilies } from '../page-composition'

describe('page composition coverage', () => {
  it('assigns every navigable route to an intentional page family', () => {
    const routes = [...router.matchAll(/name:\s*['"]([^'"]+)['"],\s*\n\s*component:/g)].map(match => match[1])
    expect(routes.length).toBeGreaterThan(50)
    expect(routes.filter(name => !(name in pageFamilies))).toEqual([])
  })

  it('distinguishes the website redirect, MCP connection and consent surfaces', () => {
    expect(pageFamilies.Home).toBe('result')
    expect(pageFamilies.MCP).toBe('connection')
    expect(pageFamilies.MCPOAuthAuthorize).toBe('auth')
  })
})
