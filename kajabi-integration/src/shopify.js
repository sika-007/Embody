import crypto from 'node:crypto';
import { config } from './config.js';

export function verifyShopifyHmac(rawBody, hmacHeader) {
  if (!hmacHeader) return false;

  const calculated = crypto
    .createHmac('sha256', config.shopifyWebhookSecret)
    .update(rawBody)
    .digest('base64');

  const expectedBuffer = Buffer.from(hmacHeader, 'base64');
  const actualBuffer = Buffer.from(calculated, 'base64');

  if (expectedBuffer.length !== actualBuffer.length) return false;
  return crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

export function getCustomerEmail(order) {
  return order.email || order.contact_email || order.customer?.email || order.billing_address?.email || '';
}

export function getCustomerName(order) {
  const firstName = order.customer?.first_name || order.billing_address?.first_name || '';
  const lastName = order.customer?.last_name || order.billing_address?.last_name || '';
  return { firstName, lastName };
}

export function sellingPlanNameFromLineItem(lineItem) {
  // Shopify order line items can expose subscription details in different shapes depending on API version/app.
  return (
    lineItem.selling_plan_name ||
    lineItem.selling_plan?.name ||
    lineItem.selling_plan_allocation?.selling_plan?.name ||
    lineItem.properties?.find?.((property) => property.name === '_selling_plan_name')?.value ||
    ''
  );
}

export function lineItemProperty(lineItem, name) {
  return lineItem.properties?.find?.((property) => property.name === name)?.value;
}

export async function fetchProductKajabiOfferId(productId) {
  if (!config.shopifyShopDomain || !config.shopifyAdminAccessToken || !productId) {
    return null;
  }

  const productGid = String(productId).startsWith('gid://')
    ? String(productId)
    : `gid://shopify/Product/${productId}`;

  const endpoint = `https://${config.shopifyShopDomain}/admin/api/${config.shopifyApiVersion}/graphql.json`;
  const query = `#graphql
    query ProductKajabiOffer($id: ID!, $namespace: String!, $key: String!) {
      product(id: $id) {
        metafield(namespace: $namespace, key: $key) {
          value
        }
      }
    }
  `;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': config.shopifyAdminAccessToken
    },
    body: JSON.stringify({
      query,
      variables: {
        id: productGid,
        namespace: config.shopifyKajabiMetafieldNamespace,
        key: config.shopifyKajabiMetafieldKey
      }
    })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Shopify metafield lookup failed: ${response.status} ${text}`);
  }

  const json = await response.json();
  if (json.errors?.length) {
    throw new Error(`Shopify GraphQL error: ${JSON.stringify(json.errors)}`);
  }

  return json.data?.product?.metafield?.value || null;
}

export async function resolveKajabiOfferId(lineItem) {
  const map = config.offerMap;
  const sellingPlanName = sellingPlanNameFromLineItem(lineItem);

  // Highest priority: explicit private line-item property, useful in controlled tests.
  const propertyOfferId = lineItemProperty(lineItem, '_kajabi_offer_id');
  if (propertyOfferId) return propertyOfferId;

  // Recommended fallback: keep IDs server-side and map by selling plan/product/variant.
  const candidateKeys = [
    sellingPlanName,
    lineItem.title,
    lineItem.name,
    lineItem.product_id ? String(lineItem.product_id) : '',
    lineItem.variant_id ? String(lineItem.variant_id) : '',
    lineItem.product_id ? `gid://shopify/Product/${lineItem.product_id}` : '',
    lineItem.variant_id ? `gid://shopify/ProductVariant/${lineItem.variant_id}` : ''
  ].filter(Boolean);

  for (const key of candidateKeys) {
    if (map[key]) return map[key];
  }

  // Production-friendly option: resolve from product metafield custom.kajabi_offer_id.
  const metafieldOfferId = await fetchProductKajabiOfferId(lineItem.product_id);
  if (metafieldOfferId) return metafieldOfferId;

  return map.default || null;
}
