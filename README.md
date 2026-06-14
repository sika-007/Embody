# The Embody Lab — Mentorship Circle Shopify Assessment

## Overview

This submission builds a simplified Shopify landing page for The Embody Lab Mentorship Circle.

The page focuses on the conversion-critical parts of the reference page:

1. Hero with monthly/quarterly plan cards
2. Inside the Program / membership benefits
3. FAQ accordion

The sections are built as reusable Shopify Liquid sections with schema controls so a non-developer can update copy, CTAs, colors, and FAQ/benefit blocks from the theme editor.

## Shopify sections added

```txt
sections/embody-mentorship-hero.liquid
sections/embody-program-benefits.liquid
sections/embody-faq.liquid
assets/embody-mentorship.css
templates/page.mentorship-circle.json
```

## Subscription implementation

The Mentorship Circle is modeled as one Shopify product with recurring payment options. The storefront uses Shopify selling plans/subscription purchase options rather than hardcoded URLs.

The hero section reads the selected product's variant and selling plan allocations, then renders the monthly and quarterly plan cards. When a customer clicks a plan card, the script clears the cart, adds only the selected plan with quantity `1`, and sends the customer directly to checkout.

This prevents duplicate membership quantities when a returning customer clicks the landing page CTA multiple times.

## Kajabi integration

The final requirement is handled with a server-side Shopify → Kajabi webhook integration.

Added files:

```txt
kajabi-integration/
  package.json
  .env.example
  src/config.js
  src/kajabi.js
  src/server.js
  src/shopify.js
  src/store.js
  src/worker.js

docs/KAJABI_INTEGRATION.md
```

### Chosen method

A custom backend listens for Shopify's `orders/paid` webhook, verifies the Shopify HMAC signature, stores an idempotent grant job, and then grants Kajabi Offer access through Kajabi's REST API.

```txt
Shopify order paid
→ verified webhook endpoint
→ durable grant job
→ background worker
→ Kajabi contact lookup/create
→ Kajabi Offer grant
→ Kajabi sends welcome/access email
```

### Why this method

I chose a server-side webhook integration because the requirement is production-critical: if the trigger is missed, the customer does not receive access.

This approach is more reliable than frontend JavaScript, checkout redirects, or manual automations because it supports:

- Shopify HMAC verification
- duplicate webhook detection
- idempotent offer grants
- retryable background jobs
- auditable grant records
- future reconciliation jobs
- secure storage of Kajabi credentials

### Kajabi requirements

To complete the production connection, the Kajabi side would need to provide:

- API `client_id`
- API `client_secret`
- Offer ID(s) to grant
- Confirmation that Kajabi should send the normal welcome/access email
- Test credentials for end-to-end validation

See `docs/KAJABI_INTEGRATION.md` for the full integration plan and local testing steps.
