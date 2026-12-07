import { Model } from '@opencode/plugin'

export interface ModelPrice {
  /** USD per million uncached input tokens. */
  input: number
  /** USD per million output tokens. */
  output: number
  /** USD per million cache-read input tokens; defaults to `input` if omitted. */
  cacheRead?: number
  /** USD per million cache-write input tokens; defaults to `input` if omitted. */
  cacheWrite?: number
}

export interface ModelIdentity {
  id: string
  modelID: string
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

const MODEL_SNAPSHOT_SUFFIX_RE = /-\d{8}$|-\d{4}-\d{2}-\d{2}$/u

type USDPerMillionTokens = Parameters<typeof Model.Cost.make>[0]['input']

function isUSDPerMillionTokens(value: number): value is USDPerMillionTokens {
  return Number.isFinite(value) && value >= 0
}

function usdPerMillionTokens(value: number): USDPerMillionTokens {
  if (!isUSDPerMillionTokens(value)) {
    throw new RangeError(`Invalid USD-per-million-token price: ${value}`)
  }

  return value
}

export function resolvePrice(
  modelID: string,
  prices: Record<string, ModelPrice>
): ModelPrice | undefined {
  const exact = prices[modelID]
  if (exact !== undefined) {
    return exact
  }

  const baseModel = modelID.replace(MODEL_SNAPSHOT_SUFFIX_RE, '')

  return baseModel === modelID ? undefined : prices[baseModel]
}

export function priceForModel(
  model: ModelIdentity,
  prices: Record<string, ModelPrice>
): ModelPrice | undefined {
  return resolvePrice(model.id, prices) ?? resolvePrice(model.modelID, prices)
}

export function toModelCost(price: ModelPrice) {
  return Model.Cost.make({
    input: usdPerMillionTokens(price.input),
    output: usdPerMillionTokens(price.output),
    cache: {
      read: usdPerMillionTokens(price.cacheRead ?? price.input),
      write: usdPerMillionTokens(price.cacheWrite ?? price.input)
    }
  })
}
