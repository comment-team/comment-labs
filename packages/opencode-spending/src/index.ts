import { Plugin } from '@opencode/plugin'
import { DEFAULT_PRICES, priceForModel, toModelCost, type ModelPrice } from './pricing'

interface SpendingOptions {
  disabled?: boolean
  prices?: Record<string, ModelPrice>
}

const PROVIDERS = [ 'anthropic', 'openai' ] as const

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

    const registration = await ctx.provider.transform(editor => {
      for (const providerID of PROVIDERS) {
        const provider = editor.get(providerID)
        if (provider === undefined) {
          continue
        }

        for (const [ modelID, model ] of provider.models) {
          const price = priceForModel(model, prices)
          if (price === undefined) {
            continue
          }

          editor.models.update(providerID, modelID, draft => {
            draft.cost = [ toModelCost(price) ]
          })
        }
      }
    })

    return async () => {
      await registration.dispose()
    }
  }
})
