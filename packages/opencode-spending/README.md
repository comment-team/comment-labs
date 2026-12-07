# OpenCode Spending

An OpenCode plugin that records completed Claude and OpenAI assistant-message token usage and estimates equivalent API spend.

## What it tracks

- Completed assistant messages from the `anthropic` and `openai` providers.
- Input, output, reasoning, and cached input token counts when OpenCode includes them.
- Daily totals by provider and model, saved in the plugin's persistent storage.
- Estimated public API pricing, with a `spending_report` tool for today, this week, this month, or all recorded usage.

Reasoning tokens are shown as a subset of output and are not charged twice. Models without a matching price still have their usage counted and are reported as unpriced.

## Install

Add the plugin to `opencode.json`:

```json
{
  "plugin": ["@comment-labs/opencode-spending"]
}
```

Invoke `spending_report` and choose `today`, `week`, `month`, or `all`.

## Price overrides

Prices are USD per million tokens. Configure exact OpenCode model IDs to override or add rates:

```json
{
  "plugin": [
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

Built-in API rates were checked against the [OpenAI pricing page](https://developers.openai.com/api/docs/pricing) and [Anthropic pricing documentation](https://platform.claude.com/docs/en/about-claude/pricing) on 2026-12-07. They are defaults, not a live pricing feed.

## Caveats

This is an estimate based on usage exposed by OpenCode, not an invoice or provider billing API. It does not account for subscription plans, negotiated rates, batch/priority modes, long-context tiers, regional multipliers, or differences in cache-write duration pricing. API pricing may not reflect the cost of requests made under a Claude or OpenAI subscription. Token usage absent from OpenCode's completed message cannot be reconstructed by this plugin.
