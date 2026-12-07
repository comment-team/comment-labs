export type Provider = 'anthropic' | 'openai'

export interface ModelPrice {
  /** USD per million uncached input tokens. */
  input: number
  /** USD per million output tokens. Includes reasoning tokens. */
  output: number
  /** USD per million cache-read input tokens; defaults to `input` if omitted. */
  cacheRead?: number
  /** USD per million cache-write input tokens; defaults to `input` if omitted. */
  cacheWrite?: number
}

export interface Usage {
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
}

export interface DailyModelTotal {
  provider: Provider
  model: string
  requests: number
  unknownPriceRequests: number
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
  cost: number
}

export interface Ledger {
  seen: string[]
  days: Record<string, Record<string, DailyModelTotal>>
}

export interface UsageRecord {
  id: string
  sessionID: string
  provider: Provider
  model: string
  timestamp: string
  usage: Usage
  cost: number | null
}

/**
 * USD per 1M tokens. Checked against provider pricing pages on 2026-12-07;
 * overrides are supported because pricing and model identifiers change.
 */
export const DEFAULT_PRICES = {
  'gpt-5.4-mini': { input: 0.75, output: 4.5, cacheRead: 0.075 },
  'gpt-5.4-nano': { input: 0.2, output: 1.25, cacheRead: 0.02 },
  'gpt-5.2': { input: 1.75, output: 14, cacheRead: 0.175 },
  'gpt-5.2-pro': { input: 21, output: 168 },
  'gpt-5.1': { input: 1.25, output: 10, cacheRead: 0.125 },
  'gpt-5-mini': { input: 0.25, output: 2, cacheRead: 0.025 },
  'gpt-5-nano': { input: 0.05, output: 0.4, cacheRead: 0.005 },
  'gpt-5': { input: 1.25, output: 10, cacheRead: 0.125 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 },
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  'claude-haiku-4-5': { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 },
  'claude-opus-4-6': { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  'claude-sonnet-4-6': { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 }
} satisfies Record<string, ModelPrice>

const PER_MILLION = 1_000_000
const MODEL_SNAPSHOT_SUFFIX_RE = /-\d{8}$|-\d{4}-\d{2}-\d{2}$/u

export function estimateCost(
  usage: Usage,
  price?: ModelPrice
): number | null {
  if (price === undefined) {
    return null
  }

  const uncachedInput = Math.max(0, usage.input - usage.cacheRead - usage.cacheWrite)
  const inputCost = uncachedInput * price.input
  const cacheReadCost = usage.cacheRead * (price.cacheRead ?? price.input)
  const cacheWriteCost = usage.cacheWrite * (price.cacheWrite ?? price.input)
  const outputCost = usage.output * price.output

  return (inputCost + cacheReadCost + cacheWriteCost + outputCost) / PER_MILLION
}

export function resolvePrice(
  model: string,
  prices: Record<string, ModelPrice>
): ModelPrice | undefined {
  const exact = prices[model]
  if (exact !== undefined) {
    return exact
  }

  const baseModel = model.replace(MODEL_SNAPSHOT_SUFFIX_RE, '')

  return baseModel === model ? undefined : prices[baseModel]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function tokenCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

/** Parse OpenCode's `message.updated` event without depending on its full union. */
export function recordFromEvent(
  event: unknown,
  prices: Record<string, ModelPrice>
): UsageRecord | undefined {
  if (!isRecord(event) || event.type !== 'message.updated' || !isRecord(event.properties)) {
    return undefined
  }

  const properties = event.properties
  const info = properties.info
  if (
    !isRecord(info)
    || info.role !== 'assistant'
    || !isRecord(info.time)
    || (typeof info.time.completed !== 'number' && typeof info.time.completed !== 'string')
    || (info.providerID !== 'anthropic' && info.providerID !== 'openai')
    || !isRecord(info.tokens)
    || typeof info.id !== 'string'
    || typeof info.modelID !== 'string'
  ) {
    return undefined
  }

  const cache = isRecord(info.tokens.cache) ? info.tokens.cache : {}
  const sessionID = typeof info.sessionID === 'string'
    ? info.sessionID
    : typeof properties.sessionID === 'string'
      ? properties.sessionID
      : 'unknown'
  const completed = info.time.completed
  const timestamp = typeof completed === 'number'
    ? new Date(completed).toISOString()
    : typeof completed === 'string'
      ? completed
      : new Date().toISOString()
  const usage: Usage = {
    input: tokenCount(info.tokens.input),
    output: tokenCount(info.tokens.output),
    reasoning: tokenCount(info.tokens.reasoning),
    cacheRead: tokenCount(cache.read),
    cacheWrite: tokenCount(cache.write)
  }

  return {
    id: `${sessionID}:${info.id}`,
    sessionID,
    provider: info.providerID,
    model: info.modelID,
    timestamp,
    usage,
    cost: estimateCost(usage, resolvePrice(info.modelID, prices))
  }
}

export function emptyLedger(): Ledger {
  return { seen: [], days: {} }
}

export function addRecord(ledger: Ledger, record: UsageRecord): Ledger {
  if (ledger.seen.includes(record.id)) {
    return ledger
  }

  const day = record.timestamp.slice(0, 10)
  const key = `${record.provider}/${record.model}`
  const totals = ledger.days[day] ?? {}
  const previous = totals[key] ?? {
    provider: record.provider,
    model: record.model,
    requests: 0,
    unknownPriceRequests: 0,
    input: 0,
    output: 0,
    reasoning: 0,
    cacheRead: 0,
    cacheWrite: 0,
    cost: 0
  }

  ledger.seen.push(record.id)
  ledger.days[day] = {
    ...totals,
    [key]: {
      ...previous,
      requests: previous.requests + 1,
      unknownPriceRequests: previous.unknownPriceRequests + (record.cost === null ? 1 : 0),
      input: previous.input + record.usage.input,
      output: previous.output + record.usage.output,
      reasoning: previous.reasoning + record.usage.reasoning,
      cacheRead: previous.cacheRead + record.usage.cacheRead,
      cacheWrite: previous.cacheWrite + record.usage.cacheWrite,
      cost: previous.cost + (record.cost ?? 0)
    }
  }

  return ledger
}

export function summarizeLedger(
  ledger: Ledger,
  period: 'today' | 'week' | 'month' | 'all',
  now = new Date()
): DailyModelTotal[] {
  const start = new Date(now)

  switch (period) {
    case 'today':
      start.setUTCHours(0, 0, 0, 0)
      break
    case 'week':
      start.setUTCDate(start.getUTCDate() - 6)
      start.setUTCHours(0, 0, 0, 0)
      break
    case 'month':
      start.setUTCDate(1)
      start.setUTCHours(0, 0, 0, 0)
      break
    case 'all':
      break
  }

  const startDay = period === 'all' ? '' : start.toISOString().slice(0, 10)
  const endDay = now.toISOString().slice(0, 10)
  const result = new Map<string, DailyModelTotal>()

  for (const [ day, models ] of Object.entries(ledger.days)) {
    if (day < startDay || day > endDay) {
      continue
    }

    for (const [ key, current ] of Object.entries(models)) {
      const previous = result.get(key)
      if (previous === undefined) {
        result.set(key, { ...current })
      } else {
        result.set(key, {
          ...previous,
          requests: previous.requests + current.requests,
          unknownPriceRequests: previous.unknownPriceRequests + current.unknownPriceRequests,
          input: previous.input + current.input,
          output: previous.output + current.output,
          reasoning: previous.reasoning + current.reasoning,
          cacheRead: previous.cacheRead + current.cacheRead,
          cacheWrite: previous.cacheWrite + current.cacheWrite,
          cost: previous.cost + current.cost
        })
      }
    }
  }

  // oxlint-disable-next-line unicorn-js/prefer-iterator-to-array -- spread is portable across OpenCode runtimes.
  return [ ...result.values() ].sort((a, b) => b.cost - a.cost)
}
