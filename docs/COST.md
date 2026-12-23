# Cost per session

All numbers below come from the real-model run in [`live-eval-results.md`](live-eval-results.md) (Gemini `gemini-3.5-flash-lite`, 23 Dec 2026). Token counts are what the API reported, including any model "thinking" tokens. Prices are the published list prices on that date. Check the [Gemini pricing page](https://ai.google.dev/gemini-api/docs/pricing) before relying on them.

## What a session uses

| Item | Model calls |
|---|---|
| Each student turn | 2: turn analysis + Margaret's reply (an escalated turn uses 1) |
| End of session | 1: feedback |
| Voice in and out | 0: browser Web Speech APIs, no per-use charge to the app |

## Measured

| Session (from the live run) | Student turns | Input tokens | Output tokens | Cost at Gemini paid list price ($0.30 / $2.50 per MTok) |
|---|---|---|---|---|
| Patient student (scenario 1) | 5 | 10,108 | 1,741 | **$0.0074** |
| Repair after pressure (scenario 4) | 5 | 10,048 | 1,773 | **$0.0075** |
| All 10 scenarios together | 28 | 53,197 | 11,673 | $0.0451 |

That is about **2,000 input and 350 output tokens per student turn**, with the feedback call included.

## Projected for a full 5–8 minute practice session

A realistic session is about 10 student turns. Each turn's prompt grows as the conversation gets longer, but only the last 14 messages (about 7 exchanges) are resent, with older context carried by the structured memory. So, as an estimate (not a measurement):

```
input  ≈ 10 turns × ~2,300 tokens + ~3,000 (feedback)  ≈ 26,000 tokens
output ≈ 10 turns × ~250 tokens   + ~1,000 (feedback)  ≈  3,500 tokens
```

| Pricing | Calculation | Per session | Per 1,000 sessions |
|---|---|---|---|
| **Gemini free tier** (default) | no charge, within Google's free-tier rate limits | **$0.00** | $0 |
| Gemini 3.5 Flash-Lite, paid Standard tier | 26,000 × $0.30/1M + 3,500 × $2.50/1M | ≈ **$0.017** | ≈ $17 |
| Anthropic Claude Haiku 5.5 | 26,000 × $0.10/1M + 3,500 × $0.50/1M | ≈ **$0.004** | ≈ $4 |

The app shows each session's own token count and estimated cost at the bottom of the feedback screen. That number is calculated from the API-reported usage and the prices set in `.env`.

## Notes
- **The free tier is for prototyping.** It has low per-minute quotas (the live run hit one quota pause, which was retried automatically), and Google may use free-tier prompts to improve its products. That's acceptable for fictional practice content. A course deployment should use a paid tier.
- Hosting is extra: one small Node instance, typically a few dollars a month on Render, Railway or Fly.io. It is not included above.
- Ways to cut costs further: merge the two per-turn calls once the prompts are stable, use context caching for the fixed persona prompt, and summarise history instead of resending it.
