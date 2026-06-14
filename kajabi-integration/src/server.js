import express from 'express';
import { config } from './config.js';
import {
  getCustomerEmail,
  getCustomerName,
  resolveKajabiOfferId,
  verifyShopifyHmac
} from './shopify.js';
import { enqueueGrantJob, hasWebhookBeenSeen, markWebhookSeen } from './store.js';
import { processGrantJobs } from './worker.js';

const app = express();

app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true, service: 'shopify-kajabi-integration' });
});

app.post('/webhooks/shopify/orders-paid', express.raw({ type: '*/*' }), async (req, res) => {
  const hmac = req.header('x-shopify-hmac-sha256');
  const webhookId = req.header('x-shopify-webhook-id');
  const topic = req.header('x-shopify-topic');

  if (!verifyShopifyHmac(req.body, hmac)) {
    return res.status(401).send('Invalid Shopify HMAC');
  }

  if (webhookId && (await hasWebhookBeenSeen(webhookId))) {
    return res.status(200).json({ ok: true, duplicate: true });
  }

  let order;
  try {
    order = JSON.parse(req.body.toString('utf8'));
  } catch {
    return res.status(400).send('Invalid JSON payload');
  }

  await markWebhookSeen(webhookId, {
    topic,
    orderId: order.id,
    orderName: order.name
  });

  const customerEmail = getCustomerEmail(order);
  const { firstName, lastName } = getCustomerName(order);
  const lineItems = Array.isArray(order.line_items) ? order.line_items : [];

  const queuedJobs = [];

  for (const lineItem of lineItems) {
    const offerId = await resolveKajabiOfferId(lineItem);
    if (!offerId) continue;

    const grantKey = `${order.id}:${lineItem.id}:${offerId}`;
    const result = await enqueueGrantJob({
      grantKey,
      orderId: order.id,
      orderName: order.name,
      lineItemId: lineItem.id,
      productId: lineItem.product_id,
      variantId: lineItem.variant_id,
      lineItemTitle: lineItem.title || lineItem.name,
      sellingPlanName: lineItem.selling_plan_name || lineItem.selling_plan?.name || '',
      offerId,
      customerEmail,
      customerFirstName: firstName,
      customerLastName: lastName
    });

    queuedJobs.push({ grantKey, ...result });
  }

  // Return 200 immediately after verification + durable queue write.
  // Kajabi calls happen out-of-band so Shopify does not time out the webhook delivery.
  res.status(200).json({ ok: true, queuedJobs });

  setImmediate(() => {
    processGrantJobs().catch((error) => {
      console.error('Kajabi worker failed', error);
    });
  });
});

app.post('/jobs/process-kajabi-grants', express.json(), async (_req, res) => {
  await processGrantJobs();
  res.status(200).json({ ok: true });
});

app.listen(config.port, () => {
  console.log(`Shopify → Kajabi integration listening on port ${config.port}`);
});
