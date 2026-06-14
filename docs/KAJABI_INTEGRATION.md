# Shopify → Kajabi Offer Access Integration

## Recommended production method

The reliable production path is a small server-side Shopify app/webhook service, not frontend JavaScript and not a theme-only integration.

**Flow**

```txt
Customer completes checkout
        ↓
Shopify fires orders/paid webhook
        ↓
Webhook endpoint verifies Shopify HMAC
        ↓
Endpoint records webhook ID + creates an idempotent grant job
        ↓
Endpoint returns 200 to Shopify quickly
        ↓
Background worker finds/creates the Kajabi contact
        ↓
Worker grants the configured Kajabi Offer
        ↓
Kajabi sends the welcome/access email
        ↓
Grant result is logged for audit/retry/manual recovery
```

## Why this method

- **Server-side only:** Kajabi credentials and Offer IDs are never exposed in the storefront.
- **Payment-safe:** `orders/paid` is used so access is granted after payment, not merely when a checkout/cart is created.
- **Verified:** The endpoint checks Shopify's `X-Shopify-Hmac-Sha256` signature before trusting the payload.
- **Duplicate-safe:** The service stores `X-Shopify-Webhook-Id` and an idempotency key of `order_id:line_item_id:kajabi_offer_id`.
- **Retryable:** Failed Kajabi calls remain in the job store and can be retried by calling `/jobs/process-kajabi-grants`.
- **Auditable:** Every queued/success/failed grant is persisted.
- **Reconciliation-ready:** In a real deployment, a scheduled job should periodically compare paid Shopify orders against successful Kajabi grants.

## Files needed

```txt
kajabi-integration/
  package.json
  .env.example
  src/
    config.js
    kajabi.js
    server.js
    shopify.js
    store.js
    worker.js
```

The included implementation is intentionally self-contained for the take-home assessment. It uses a JSON file in `kajabi-integration/data/kajabi-sync-store.json` as a lightweight durable store. In production, I would replace that with Postgres/Supabase/Redis + a proper queue such as BullMQ, Cloud Tasks, SQS, or QStash.

## Webhook endpoint

```txt
POST /webhooks/shopify/orders-paid
```

Recommended Shopify webhook topic:

```txt
orders/paid
```

This can be registered through Shopify app configuration or the GraphQL Admin API.

## Kajabi Offer resolution

The webhook service resolves which Kajabi Offer to grant in this order:

1. A private line item property named `_kajabi_offer_id`, useful only for controlled internal tests.
2. Server-side `KAJABI_OFFER_MAP_JSON`, keyed by selling plan name, product title, Shopify product ID, variant ID, or `default`.
3. Shopify product metafield lookup via Admin GraphQL:

```txt
namespace: custom
key: kajabi_offer_id
```

For this assessment, the safest setup is usually the server-side mapping:

```json
{
  "Monthly": "kajabi_monthly_offer_id",
  "Quarterly": "kajabi_quarterly_offer_id",
  "default": "kajabi_default_offer_id"
}
```

If both monthly and quarterly subscriptions grant the same Kajabi product, both values can point to the same Offer ID.

## Kajabi side needed to complete production setup

The Kajabi admin would need to provide:

- Kajabi API `client_id`
- Kajabi API `client_secret`
- Kajabi Offer ID for the monthly membership
- Kajabi Offer ID for the quarterly membership, if different
- Confirmation that the Offer grant should trigger Kajabi's normal welcome/access email
- A test Kajabi account or sandbox credentials for end-to-end testing

## Local test steps

```bash
cd kajabi-integration
cp .env.example .env
npm install
npm run dev
```

Set `KAJABI_ENABLE_API_CALLS=false` first to test Shopify HMAC verification and queue creation without calling Kajabi. Then expose the local server with a tunnel such as ngrok or Cloudflare Tunnel and point the Shopify `orders/paid` webhook to:

```txt
https://your-tunnel-url/webhooks/shopify/orders-paid
```

After a successful test order, check:

```txt
kajabi-integration/data/kajabi-sync-store.json
```

When Kajabi credentials are available, set:

```txt
KAJABI_ENABLE_API_CALLS=true
```

Then repeat the test order and confirm that the Kajabi contact receives the Offer access email.

## Production notes

For production I would deploy this as a small custom Shopify app or serverless service with:

- HTTPS only
- Webhook HMAC verification
- A real database table for webhook deliveries, jobs, and grants
- Queue-backed retries with exponential backoff
- Dead-letter/manual retry dashboard
- Scheduled reconciliation of recent paid orders vs successful Kajabi grants
- Alerts when grant jobs fail repeatedly
- Secrets stored in the hosting provider's secret manager, never in the theme or repo

## Important limitation

This integration belongs outside the Shopify theme. A theme cannot securely hold Kajabi API credentials, verify Shopify webhook signatures, or reliably retry failed API calls after checkout.
