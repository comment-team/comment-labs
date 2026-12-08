import { describe, expect, it } from 'vitest'
import {
  priceForModel,
  resolvePrice,
  toModelCost,
  type ModelPrice
} from '../src/pricing'

describe('resolvePrice', () => {
  const prices = {
    'gpt-5.2': { input: 1.75, output: 14, cacheRead: 0.175 },
    'gpt-5.2-pro': { input: 21, output: 168 }
  } satisfies Record<string, ModelPrice>

  it('resolves exact IDs and dated snapshots without matching a different model variant', () => {
    expect(resolvePrice('gpt-5.2', prices)).toBe(prices['gpt-5.2'])
    expect(resolvePrice('gpt-5.2-2026-11-15', prices)).toBe(prices['gpt-5.2'])
    expect(resolvePrice('gpt-5.2-pro', prices)).toBe(prices['gpt-5.2-pro'])
    expect(resolvePrice('gpt-5.2-pro-preview', prices)).toBeUndefined()
  })

  it('matches either the OpenCode model ID or the provider model ID', () => {
    expect(priceForModel(
      { id: 'custom-sonnet', modelID: 'claude-sonnet-5-5' },
      { 'claude-sonnet-5-5': { input: 2, output: 10 } }
    )).toStrictEqual({ input: 2, output: 10 })
  })

  it('prefers the OpenCode model ID when both IDs have configured prices', () => {
    expect(priceForModel(
      { id: 'custom-sonnet', modelID: 'claude-sonnet-5-5' },
      {
        'custom-sonnet': { input: 1, output: 2 },
        'claude-sonnet-5-5': { input: 3, output: 4 }
      }
    )).toStrictEqual({ input: 1, output: 2 })
  })
})

describe('toModelCost', () => {
  it('fills OpenCode input, output, and cache prices per million tokens', () => {
    expect(toModelCost({
      input: 2,
      output: 10,
      cacheRead: 0.1,
      cacheWrite: 2.5
    })).toStrictEqual({
      input: 2,
      output: 10,
      cache: { read: 0.1, write: 2.5 }
    })
  })

  it('defaults unspecified cache prices to the input price', () => {
    expect(toModelCost({ input: 1, output: 3 })).toStrictEqual({
      input: 1,
      output: 3,
      cache: { read: 1, write: 1 }
    })
  })
})
