import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { evaluateHotspotNumstat } from '../check-upstream-hotspots.mjs'

describe('check-upstream-hotspots', () => {
  it('allows small 1-3 line hook additions and sibling *_ohlao.go files of any size', () => {
    const numstat = [
      '4\t1\tbackend/internal/handler/openai_gateway_handler.go',
      '220\t0\tbackend/internal/handler/openai_gateway_ohlao.go',
      '12\t3\tbackend/internal/handler/gateway_handler.go',
      '150\t0\tbackend/internal/handler/gateway_handler_ohlao.go',
    ].join('\n')
    assert.deepEqual(evaluateHotspotNumstat(numstat, 25), [])
  })

  it('flags guarded upstream hotspots when added lines exceed threshold', () => {
    const numstat = [
      '42\t3\tbackend/internal/handler/openai_gateway_handler.go',
      '30\t0\tbackend/internal/service/openai_account_scheduler.go',
      '5\t0\tbackend/internal/service/openai_ws_forwarder_support.go',
    ].join('\n')
    const violations = evaluateHotspotNumstat(numstat, 25)
    assert.equal(violations.length, 2)
    assert.equal(violations[0].filePath, 'backend/internal/handler/openai_gateway_handler.go')
    assert.equal(violations[0].companion, 'backend/internal/handler/openai_gateway_ohlao.go')
    assert.equal(violations[1].filePath, 'backend/internal/service/openai_account_scheduler.go')
    assert.equal(violations[1].companion, 'backend/internal/service/openai_account_scheduler_ohlao.go')
  })
})
