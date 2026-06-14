export function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export function optionalEnv(name, fallback = '') {
  return process.env[name] || fallback;
}

export function parseOfferMap() {
  const raw = optionalEnv('KAJABI_OFFER_MAP_JSON', '{}');
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`KAJABI_OFFER_MAP_JSON must be valid JSON. ${error.message}`);
  }
}

export const config = {
  port: Number(optionalEnv('PORT', '3000')),
  shopifyWebhookSecret: requiredEnv('SHOPIFY_WEBHOOK_SECRET'),
  shopifyShopDomain: optionalEnv('SHOPIFY_SHOP_DOMAIN'),
  shopifyAdminAccessToken: optionalEnv('SHOPIFY_ADMIN_ACCESS_TOKEN'),
  shopifyApiVersion: optionalEnv('SHOPIFY_API_VERSION', '2026-01'),
  shopifyKajabiMetafieldNamespace: optionalEnv('SHOPIFY_KAJABI_METAFIELD_NAMESPACE', 'custom'),
  shopifyKajabiMetafieldKey: optionalEnv('SHOPIFY_KAJABI_METAFIELD_KEY', 'kajabi_offer_id'),
  kajabiClientId: optionalEnv('KAJABI_CLIENT_ID'),
  kajabiClientSecret: optionalEnv('KAJABI_CLIENT_SECRET'),
  kajabiApiBaseUrl: optionalEnv('KAJABI_API_BASE_URL', 'https://api.kajabi.com'),
  kajabiEnableApiCalls: optionalEnv('KAJABI_ENABLE_API_CALLS', 'false') === 'true',
  offerMap: parseOfferMap()
};
