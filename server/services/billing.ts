import crypto from 'node:crypto';

const processedWebhookIds = new Set<string>();
const MAX_TRACKED_EVENTS = 5000;

export function isBillingConfigured(): boolean {
  return Boolean(process.env['STRIPE_WEBHOOK_SECRET']);
}

export function verifyStripeWebhookSignature(input: {
  rawBody: Buffer;
  signatureHeader: string | undefined;
  secret: string;
  toleranceSeconds?: number;
}): boolean {
  if (!input.signatureHeader) return false;
  const parts = input.signatureHeader.split(',');
  let timestamp: string | undefined;
  const signatures: string[] = [];

  for (const part of parts) {
    const [k, v] = part.split('=', 2);
    if (k === 't') timestamp = v;
    if (k === 'v1' && v) signatures.push(v);
  }
  if (!timestamp || signatures.length === 0) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum)) return false;
  const tolerance = input.toleranceSeconds ?? 300;
  if (Math.abs(Math.floor(Date.now() / 1000) - tsNum) > tolerance) {
    return false;
  }

  const signedPayload = `${timestamp}.${input.rawBody.toString('utf8')}`;
  const expected = crypto
    .createHmac('sha256', input.secret)
    .update(signedPayload, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');

  return signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, 'utf8');
    return expectedBuf.length === sigBuf.length && crypto.timingSafeEqual(expectedBuf, sigBuf);
  });
}

export function markWebhookEventProcessed(eventId: string): boolean {
  if (processedWebhookIds.has(eventId)) {
    return false; // Duplicate / idempotent replay
  }
  if (processedWebhookIds.size >= MAX_TRACKED_EVENTS) {
    const oldest = processedWebhookIds.values().next().value;
    if (oldest) processedWebhookIds.delete(oldest);
  }
  processedWebhookIds.add(eventId);
  return true;
}
