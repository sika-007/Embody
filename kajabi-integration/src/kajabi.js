import { config } from './config.js';

let cachedToken = null;
let tokenExpiresAt = 0;

async function getKajabiAccessToken() {
  if (!config.kajabiEnableApiCalls) {
    return 'dry-run-token';
  }

  if (!config.kajabiClientId || !config.kajabiClientSecret) {
    throw new Error('Kajabi credentials are required when KAJABI_ENABLE_API_CALLS=true.');
  }

  const now = Date.now();
  if (cachedToken && tokenExpiresAt > now + 60_000) return cachedToken;

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.kajabiClientId,
    client_secret: config.kajabiClientSecret
  });

  const response = await fetch(`${config.kajabiApiBaseUrl}/v1/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json'
    },
    body
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Kajabi token request failed: ${response.status} ${text}`);
  }

  const json = await response.json();
  cachedToken = json.access_token;
  tokenExpiresAt = Date.now() + Number(json.expires_in || 3600) * 1000;
  return cachedToken;
}

async function kajabiRequest(path, options = {}) {
  const token = await getKajabiAccessToken();

  if (!config.kajabiEnableApiCalls) {
    return {
      dryRun: true,
      method: options.method || 'GET',
      path,
      body: options.body ? JSON.parse(options.body) : undefined
    };
  }

  const response = await fetch(`${config.kajabiApiBaseUrl}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const responseText = await response.text();
  const json = responseText ? JSON.parse(responseText) : null;

  if (!response.ok) {
    throw new Error(`Kajabi API failed: ${response.status} ${responseText}`);
  }

  return json;
}

export async function findKajabiContactByEmail(email) {
  // Kajabi's account-level filters can vary by endpoint version. This request is intentionally isolated
  // so the exact query string can be adjusted without changing the webhook architecture.
  const encodedEmail = encodeURIComponent(email);
  const response = await kajabiRequest(`/v1/contacts?filter[email]=${encodedEmail}`);
  return response?.data?.[0] || null;
}

export async function createKajabiContact({ email, firstName, lastName }) {
  return kajabiRequest('/v1/contacts', {
    method: 'POST',
    body: JSON.stringify({
      data: {
        type: 'contacts',
        attributes: {
          email,
          first_name: firstName || undefined,
          last_name: lastName || undefined
        }
      }
    })
  });
}

export async function findOrCreateKajabiContact(customer) {
  if (!customer.email) throw new Error('Cannot create Kajabi access without a customer email.');

  const existing = await findKajabiContactByEmail(customer.email);
  if (existing?.id) return existing;

  const created = await createKajabiContact(customer);
  return created?.data || created;
}

export async function grantOfferToContact({ contactId, offerId }) {
  if (!contactId) throw new Error('Missing Kajabi contact ID.');
  if (!offerId) throw new Error('Missing Kajabi offer ID.');

  return kajabiRequest(`/v1/contacts/${contactId}/relationships/offers`, {
    method: 'POST',
    body: JSON.stringify({
      data: [
        {
          type: 'offers',
          id: String(offerId)
        }
      ]
      // Do not pass meta.send_customer_welcome_email=false.
      // The desired production behavior is for Kajabi to send the normal welcome/access email.
    })
  });
}

export async function grantKajabiOfferForOrderLine(job) {
  const contact = await findOrCreateKajabiContact({
    email: job.customerEmail,
    firstName: job.customerFirstName,
    lastName: job.customerLastName
  });

  return grantOfferToContact({
    contactId: contact.id,
    offerId: job.offerId
  });
}
