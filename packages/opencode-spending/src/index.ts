import { Plugin } from '@opencode/plugin'
import {
  addRecord,
  DEFAULT_PRICES,
  emptyLedger,
  recordFromEvent,
  summarizeLedger,
  type DailyModelTotal,
  type Ledger,
  type ModelPrice
} from './core'

interface SpendingOptions {
  disabled?: boolean
  prices?: Record<string, ModelPrice>
}

const STORAGE_KEY = 'ledger-v1'

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isDailyModelTotal(value: unknown): value is DailyModelTotal {
  if (!isRecord(value)) {
    return false
  }

  return 'provider' in value
    && (value.provider === 'anthropic' || value.provider === 'openai')
    && 'model' in value
    && typeof value.model === 'string'
    && 'requests' in value
    && typeof value.requests === 'number'
    && 'unknownPriceRequests' in value
    && typeof value.unknownPriceRequests === 'number'
    && 'input' in value
    && typeof value.input === 'number'
    && 'output' in value
    && typeof value.output === 'number'
    && 'reasoning' in value
    && typeof value.reasoning === 'number'
    && 'cacheRead' in value
    && typeof value.cacheRead === 'number'
    && 'cacheWrite' in value
    && typeof value.cacheWrite === 'number'
    && 'cost' in value
    && typeof value.cost === 'number'
}

function readLedger(value: unknown): Ledger {
  if (
    !isRecord(value)
    || !('seen' in value)
    || !Array.isArray(value.seen)
    || !value.seen.every(item => typeof item === 'string')
    || !('days' in value)
    || !isRecord(value.days)
  ) {
    return emptyLedger()
  }

  const days: Ledger['days'] = {}

  for (const [ day, rawModels ] of Object.entries(value.days)) {
    if (!isRecord(rawModels)) {
      continue
    }

    const models: Record<string, DailyModelTotal> = {}

    for (const [ key, total ] of Object.entries(rawModels)) {
      if (isDailyModelTotal(total)) {
        models[key] = total
      }
    }

    days[day] = models
  }

  return { seen: value.seen, days }
}

function toJson(ledger: Ledger): JsonValue {
  const days: Record<string, JsonValue> = {}

  for (const [ day, totals ] of Object.entries(ledger.days)) {
    const models: Record<string, JsonValue> = {}

    for (const [ key, total ] of Object.entries(totals)) {
      models[key] = {
        provider: total.provider,
        model: total.model,
        requests: total.requests,
        unknownPriceRequests: total.unknownPriceRequests,
        input: total.input,
        output: total.output,
        reasoning: total.reasoning,
        cacheRead: total.cacheRead,
        cacheWrite: total.cacheWrite,
        cost: total.cost
      }
    }

    days[day] = models
  }

  return { seen: [ ...ledger.seen ], days }
}

const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    period: {
      type: 'string',
      enum: [ 'today', 'week', 'month', 'all' ],
      description: 'Which period to report. Defaults to week.'
    }
  },
  required: [],
  additionalProperties: false
} as const

function formatReport(ledger: Ledger, period: 'today' | 'week' | 'month' | 'all'): string {
  const totals = summarizeLedger(ledger, period)
  if (totals.length === 0) {
    return `No Claude or OpenAI token usage recorded for ${period}.`
  }

  const totalCost = totals.reduce((sum, item) => sum + item.cost, 0)
  const unknown = totals.reduce((sum, item) => sum + item.unknownPriceRequests, 0)
  const lines = [
    `Estimated API spend (${period}): $${totalCost.toFixed(4)}`,
    ...totals.map(item =>
      `- ${item.provider}/${item.model}: $${item.cost.toFixed(4)}; ${item.requests} requests; ${item.input.toLocaleString()} input, ${item.output.toLocaleString()} output tokens${item.cacheRead > 0 ? `, ${item.cacheRead.toLocaleString()} cached-read` : ''}${item.cacheWrite > 0 ? `, ${item.cacheWrite.toLocaleString()} cached-write` : ''}${item.unknownPriceRequests > 0 ? `; ${item.unknownPriceRequests} request(s) missing a configured price` : ''}`)
  ]

  if (unknown > 0) {
    lines.push(`Note: ${unknown} request(s) had no matching price, so their token counts are included but their cost is not.`)
  }

  lines.push('Estimate uses public API token rates; subscriptions, negotiated discounts, long-context tiers, and provider-specific adjustments may differ.')

  return lines.join('\n')
}

export default Plugin.define({
  id: 'opencode-spending',
  async setup(ctx) {
    const options = ctx.options as SpendingOptions
    if (options.disabled === true) {
      return () => {
        // Disabled plugin has no resources to clean up.
      }
    }

    const prices = { ...DEFAULT_PRICES, ...options.prices }

    await ctx.tool.transform(editor => {
      editor.add({
        name: 'spending_report',
        description: 'Show estimated Claude and OpenAI API spend from tracked token usage.',
        input: REPORT_SCHEMA,
        async execute(input) {
          const value = isRecord(input) && 'period' in input
            ? input.period
            : undefined
          const periods = [ 'today', 'week', 'month', 'all' ] as const
          const period = periods.find(item => item === value) ?? 'week'
          const ledger = readLedger(await ctx.storage.get(STORAGE_KEY))

          return { content: formatReport(ledger, period) }
        }
      })
    })

    const controller = new AbortController()
    const events = ctx.event.subscribe()
    const iterator = events[Symbol.asyncIterator]()
    const consume = async () => {
      try {
        while (!controller.signal.aborted) {
          const next = await iterator.next()
          if (next.done === true) {
            break
          }

          const event = next.value
          const record = recordFromEvent(event, prices)
          if (record === undefined) {
            continue
          }

          const ledger = readLedger(await ctx.storage.get(STORAGE_KEY))
          const updated = addRecord(ledger, {
            id: record.id,
            sessionID: record.sessionID,
            provider: record.provider,
            model: record.model,
            timestamp: record.timestamp,
            usage: record.usage,
            cost: record.cost
          })
          await ctx.storage.set(STORAGE_KEY, toJson(updated))
        }
      } catch {
        // A dropped event stream must not destabilize the OpenCode server.
      }
    }

    // The event listener must not block plugin setup; consume handles stream failures itself.
    // oxlint-disable-next-line eslint/no-void
    void consume()

    return async () => {
      controller.abort()
      await iterator.return?.()
    }
  }
})
