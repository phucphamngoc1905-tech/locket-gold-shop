import crypto from 'node:crypto';

const PAYOS_API_BASE = 'https://api-merchant.payos.vn';

function sortAndFormatData(obj) {
  return Object.keys(obj)
    .sort()
    .map((key) => {
      let val = obj[key];
      if (val === null || val === undefined || val === 'null' || val === 'undefined') {
        val = '';
      } else if (typeof val === 'object') {
        val = JSON.stringify(val);
      }
      return `${key}=${val}`;
    })
    .join('&');
}

export function signPayosData(obj, checksumKey) {
  const query = sortAndFormatData(obj);
  return crypto.createHmac('sha256', checksumKey).update(query).digest('hex');
}

export function verifyPayosWebhookSignature(webhookBody, checksumKey) {
  if (!webhookBody?.data || !webhookBody?.signature || !checksumKey) return false;
  const expected = signPayosData(webhookBody.data, checksumKey);
  const bufA = Buffer.from(String(expected), 'utf8');
  const bufB = Buffer.from(String(webhookBody.signature), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function createPayosPaymentLink({
  clientId,
  apiKey,
  checksumKey,
  orderCodeNum,
  amount,
  description,
  returnUrl,
  cancelUrl,
}) {
  const signPayload = {
    amount,
    cancelUrl,
    description,
    orderCode: orderCodeNum,
    returnUrl,
  };
  const signature = signPayosData(signPayload, checksumKey);

  const res = await fetch(`${PAYOS_API_BASE}/v2/payment-requests`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-client-id': clientId,
      'x-api-key': apiKey,
    },
    body: JSON.stringify({
      ...signPayload,
      signature,
    }),
    signal: AbortSignal.timeout(10000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.code !== '00' || !data.data) {
    throw new Error(data.desc || data.message || `PayOS HTTP ${res.status}`);
  }
  return data.data;
}
