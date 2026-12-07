import { describe, expect, it } from 'vitest'
import {
  addRecord,
  estimateCost,
  emptyLedger,
  recordFromEvent,
  resolvePrice,
  summarizeLedger,
  type UsageRecord
} from '../src/core'

describe('estimateCost', () => {
  it('prices uncached, cached, and output tokens independently', () => {
    const cost = estimateCost(
      { input: 100, output: 50, reasoning: 10, cacheRead: 25, cacheWrite: 25 },
      { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 1.25 }
    )

    expect(cost).toBeCloseTo((50 + 2.5 + 31.25 + 100) / 1_000_000)
  })

  it('does not invent a price for an unknown model', () => {
    expect(estimateCost(
      { input: 1, output: 1, reasoning: 0, cacheRead: 0, cacheWrite: 0 }
    )).toBeNull()
  })

  it('resolves dated snapshots without matching a different model variant', () => {
    const prices = {
      'gpt-5.2': { input: 1.75, output: 14 },
      'gpt-5.2-pro': { input: 21, output: 168 }
    }

    expect(resolvePrice('gpt-5.2-2026-11-15', prices)).toStrictEqual(prices['gpt-5.2'])
    expect(resolvePrice('gpt-5.2-pro', prices)).toStrictEqual(prices['gpt-5.2-pro'])
    expect(resolvePrice('gpt-5.2-pro-preview', prices)).toBeUndefined()
  })
})

describe('recordFromEvent', () => {
  it('records only completed assistant messages from Claude or OpenAI', () => {
    const event = {
      type: 'message.updated',
      properties: {
        sessionID: 'session-1',
        info: {
          id: 'message-1',
          role: 'assistant',
          providerID: 'anthropic',
          modelID: 'claude-sonnet-5',
          time: { completed: 1_770_000_000_000 },
          tokens: {
            input: 100,
            output: 20,
            reasoning: 5,
            cache: { read: 30, write: 10 }
          }
        }
      }
    }

    expect(recordFromEvent({
      ...event,
      properties: {
        ...event.properties,
        info: { ...event.properties.info, modelID: 'claude-sonnet-5-20261105' }
      }
    }, { 'claude-sonnet-5': { input: 2, output: 10 } })).toMatchObject({
      id: 'session-1:message-1',
      provider: 'anthropic',
      model: 'claude-sonnet-5-20261105',
      usage: { input: 100, output: 20, reasoning: 5, cacheRead: 30, cacheWrite: 10 }
    })
    expect(recordFromEvent({ ...event, type: 'session.updated' }, {})).toBeUndefined()
    expect(recordFromEvent({
      ...event,
      properties: { ...event.properties, info: { ...event.properties.info, role: 'user' } }
    }, {})).toBeUndefined()
  })
})

describe('ledger', () => {
  it('deduplicates message updates and summarizes by period', () => {
    const record: UsageRecord = {
      id: 'session-1:message-1',
      sessionID: 'session-1',
      provider: 'openai',
      model: 'gpt-5.2',
      timestamp: '2026-12-07T10:00:00.000Z',
      usage: { input: 100, output: 20, reasoning: 10, cacheRead: 0, cacheWrite: 0 },
      cost: 0.0001
    }
    const ledger = addRecord(emptyLedger(), record)

    expect(addRecord(ledger, record)).toBe(ledger)
    expect(summarizeLedger(ledger, 'today', new Date('2026-12-07T12:00:00.000Z'))).toMatchObject([
      { requests: 1, input: 100, output: 20, cost: 0.0001 }
    ])
    expect(summarizeLedger(ledger, 'today', new Date('2026-12-08T12:00:00.000Z'))).toHaveLength(0)
  })
})
