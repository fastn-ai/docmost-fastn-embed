import { createHmac } from 'node:crypto';

// Standard Webhooks (https://www.standardwebhooks.com) HMAC-SHA256 signing.
// A "whsec_" secret is base64 after the prefix; any other value is used as-is.
export function signingKey(secret: string): Buffer {
  return secret.startsWith('whsec_')
    ? Buffer.from(secret.slice('whsec_'.length), 'base64')
    : Buffer.from(secret, 'utf8');
}

export function signDelivery(
  secret: string,
  id: string,
  timestamp: number,
  body: string,
): string {
  const mac = createHmac('sha256', signingKey(secret))
    .update(`${id}.${timestamp}.${body}`)
    .digest('base64');
  return `v1,${mac}`;
}
