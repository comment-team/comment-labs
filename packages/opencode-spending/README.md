# OpenCode Model Pricing

An OpenCode plugin that supplies model pricing metadata to OpenCode for Claude and OpenAI models.

## What it does

- Uses OpenCode's provider transform API to populate the `cost` field on matching `anthropic` and `openai` model definitions.
- Pricing is per million tokens, including input, output, cache-read, and cache-write rates.
- OpenCode can use the model cost metadata in its own model and usage displays; this plugin does not add a reporting tool or store usage.
- Models without a matching built-in or configured price are left unchanged.

## Install

Add the plugin to `opencode.json` or `opencode.jsonc`:

```jsonc
{
  "plugins": ["@comment-labs/opencode-spending"]
}
```

## Price overrides

Built-in prices are USD per million tokens. Configure exact OpenCode model IDs to override built-in prices or add prices for additional models:

```jsonc
{
  "plugins": [
    {
      "package": "@comment-labs/opencode-spending",
      "options": {
        "prices": {
          "my-model-id": {
            "input": 1.25,
            "output": 10,
            "cacheRead": 0.125,
            "cacheWrite": 1.25
          }
        }
      }
    }
  ]
}
```

Built-in API rates were checked against the [OpenAI pricing page](https://developers.openai.com/api/docs/pricing) and [Anthropic pricing documentation](https://platform.claude.com/docs/en/about-claude/pricing) on 2026-12-07. They are static defaults, not a live pricing feed.

## Caveats

Prices can change, and the built-in table may not include every model or pricing tier. Overrides let you provide your own rates. This supplies public API pricing metadata; it does not calculate subscription-plan charges or negotiated rates.
