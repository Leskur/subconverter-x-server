import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { detectOutputClient } from '../src/core/client.js'

describe('detectOutputClient', () => {
  it('maps shadowrocket target aliases to clash', () => {
    assert.equal(detectOutputClient('shadowrocket', undefined), 'clash')
    assert.equal(detectOutputClient('shadow-rocket', undefined), 'clash')
    assert.equal(detectOutputClient('ShadowRocket', undefined), 'clash')
  })

  it('maps Shadowrocket User-Agent to clash', () => {
    assert.equal(detectOutputClient(undefined, 'Shadowrocket/2.2.93'), 'clash')
    assert.equal(detectOutputClient(undefined, 'shadow-rocket/1.0'), 'clash')
  })

  it('keeps surge target and UA on surge', () => {
    assert.equal(detectOutputClient('surge', undefined), 'surge')
    assert.equal(detectOutputClient(undefined, 'Surge iOS/2598'), 'surge')
  })

  it('prefers target over conflicting User-Agent', () => {
    assert.equal(detectOutputClient('surge', 'Shadowrocket/2.2.93'), 'surge')
    assert.equal(detectOutputClient('shadowrocket', 'Surge iOS/2598'), 'clash')
  })
})
