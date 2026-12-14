# n8n-nodes-ephemeris

n8n community node for [Ephemeris](https://ephemeris.cascade.industries), a hosted time-series forecasting API. Send numeric history, get probabilistic (quantile) forecasts from a panel of zero-shot foundation models. Nothing is trained on your data.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) · [Limits](#rate-limit-and-costs) · [Templates](#workflow-templates) · [Licence](#licence)

## Installation

In n8n: **Settings → Community nodes → Install**, enter `n8n-nodes-ephemeris`, accept the risk notice and install. See the [n8n community nodes guide](https://docs.n8n.io/integrations/community-nodes/installation/gui-install/). For self-hosted n8n you can also run `npm install n8n-nodes-ephemeris` in your n8n nodes directory.

## Credentials

1. Sign up at <https://ephemeris.cascade.industries/sign-up> and create an API key in the dashboard (`pc_live_...`). Keys are shown once.
2. In n8n create an **Ephemeris API** credential and paste the key. It is sent as `Authorization: Bearer <key>`.
3. The credential test calls `GET /balance`.

Use a separate key per integration: anyone holding a key can spend the account's credits.

## Operations

### Forecast → Create (`POST /forecast`)

Spends credits. Fields:

| Field | Notes |
| --- | --- |
| Series Input | **Values From a Field**: one series read from a field of the input item (dot notation allowed). The value can be an array of numbers or a comma-separated string, oldest first. **Raw JSON**: a JSON array of series objects (`values`, optional `freq`, optional `covariates`), up to 64 per call. An object with a `series` array is accepted too. |
| Horizon | Steps to forecast, 1 to 4096. |
| Mode | `route` (Ephemeris picks a model, cheapest good default), `ensemble` (all compatible models, costs more) or `explicit`. |
| Model Name or ID | Only for `explicit`. Loaded live from `GET /models`. |
| Quantiles | Comma-separated levels strictly between 0 and 1, up to 21. Default `0.1,0.5,0.9`; empty uses the API default. |
| Simplify | Off: the raw API response (`forecasts`, `meta`). On: one item per input series, see below. |
| Idempotency Key | Sent as the `Idempotency-Key` header. Empty generates a fresh key per item. Retrying with the same key and an identical body replays the stored result without charging; a different body is a 409. |
| Options | Frequency (`D`, `H`, `5min`, ...; used with "Values From a Field"), Context Length, and for ensembles Combine (`mixture`, `vincentize`) and Top K. |

Covariates are not exposed as fields: put them inside each series object in Raw JSON mode (`"covariates": {"past": {...}, "future": {...}}`).

**Simplify output**, one item per series:

```json
{
  "series_index": 0,
  "median": [105.2, 105.7, 106.1],
  "low": [103.8, 104.1, 104.5],
  "high": [106.9, 107.4, 108.0],
  "low_quantile": "0.1",
  "high_quantile": "0.9",
  "settled_mc": "12",
  "balance_mc": "4988",
  "models_used": ["chronos2"],
  "request_id": "model_01J..."
}
```

`median` is the 0.5 level. `low`/`high` are the 0.1 and 0.9 levels when present, otherwise the lowest and highest levels returned. `settled_mc` and `balance_mc` are millicredits (1000 mc = 1 credit) and are the same on every item of one call. Simplify needs the 0.5 quantile.

These are marginal quantiles per step. Summing medians gives a point estimate of a total, not a probability, and quantiles must not be summed across steps into a range for the total.

### Model → List (`GET /models`)

One item per model: name, capabilities, horizon limits, price. Call it before using `explicit` mode.

### Account → Get Balance (`GET /balance`)

Returns `balance_mc` and `active_holds_mc` (credits reserved by forecasts in flight are excluded from the spendable balance).

### Account → Get Usage (`GET /usage`)

One item per billed request, newest first (`requestId`, `estimatedMc`, `settledMc`, `status`, ...). Use **Return All** or a **Limit**.

### Feedback → Send (`POST /feedback`)

Free and optional. Send the values that actually happened for one of your past forecasts so the service can tune ensemble weights and routing. Give the forecast's `meta.request_id` and either one realized path from a field, or Raw JSON with one realized path per series, in order. Unknown, expired or other accounts' IDs return 404.

## Errors

Failures surface as node errors with a clear message. Enable **Continue On Fail** to get `{ error, description, httpCode }` items instead.

- **401**: missing, invalid or revoked key.
- **402**: insufficient credits. Nothing is charged; the message includes the balance, the amount required and the `topup_url`.
- **429**: rate limited. The message includes the `Retry-After` seconds.
- **400 / 409 / 503**: invalid request, idempotency conflict, temporarily unavailable.

The node does not retry on its own, so credits are never spent twice by surprise. Use n8n's **Retry On Fail** setting together with a fixed **Idempotency Key** if you want safe retries.

## Rate limit and costs

Forecasts use a token bucket of **10 per minute with a burst of 20**. A forecast spends 1 token and an ensemble up to 4 (fewer with Top K). Calls that would wait longer than 30 seconds return 429.

**Tip: batch up to 64 series into one call** (Raw JSON mode, or aggregate rows into an array first). One request is one token no matter how many series it holds, and it keeps you well under the limit. A request holds at most 64 series and 256 slots in total.

Cost is per model run: price per slot × slots × ceil(horizon / 64). History length does not change the price. See <https://ephemeris.cascade.industries/pricing>.

## Workflow templates

Import from the `templates/` folder (**Workflows → Import from file**). Both are inactive and contain placeholders.

- `stock-reorder-alert.json`: weekly, read daily sales from Google Sheets, forecast 14 days, compare summed median demand over the lead time with stock, alert by email and Slack.
- `ai-credit-runway.json`: daily, fetch daily spend over HTTP, forecast 30 days, warn in Slack when cumulative median spend would use the remaining budget in under 14 days.

## Resources

- [Ephemeris API docs](https://ephemeris.cascade.industries/docs)
- [n8n community nodes](https://docs.n8n.io/integrations/#community-nodes)

## Licence

[MIT](LICENSE.md)
