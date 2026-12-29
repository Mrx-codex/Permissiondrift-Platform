import path from 'node:path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  buildAuthorizationUrl,
  exchangeAuthorizationCode,
  getProviderConfigStatus,
  refreshProviderToken,
  revokeProviderToken,
  syncProviderInventory,
} from './server/adapters/providers.ts';
import { computeCanonicalHash, isPersistentEncryptionConfigured } from './server/lib/crypto.ts';
import { logStructured } from './server/lib/logger.ts';
import {
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteEncryptedCredentials,
  getAppUrl,
  getCredentialMeta,
  getDecryptedCredentials,
  getRedirectUri,
  listVaultStats,
  renderOAuthCallbackHtml,
  storeEncryptedCredentials,
} from './server/lib/oauthHelpers.ts';
import {
  createRateLimiter,
  isPlatformAdminToken,
  requireAuth,
  requirePlatformAdmin,
  type AuthRequest,
} from './server/middleware/security.ts';
import { buildOpenApiDocument } from './server/openapi.ts';
import {
  isBillingConfigured,
  markWebhookEventProcessed,
  verifyStripeWebhookSignature,
} from './server/services/billing.ts';
import { detectPermissionDrift } from './server/services/driftEngine.ts';
import { isEmailProviderConfigured, sendAlertEmail } from './server/services/notifications.ts';
import { generateCsvReport, generatePdfReport } from './server/services/reportGenerator.ts';
import { evaluateRiskRules } from './server/services/riskEngine.ts';

dotenv.config();

const app = express();
const startedAt = Date.now();

// Required behind Nginx / Cloud Run reverse proxy so Secure cookies work cleanly
app.set('trust proxy', 1);

// Security headers (relaxed CSP for Vite preview iframe & fonts)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    frameguard: false,
  }),
);
app.use(cookieParser());

// Stripe webhook MUST read raw bytes before express.json()
app.post(
  '/api/billing/webhook',
  express.raw({ type: 'application/json', limit: '1mb' }),
  createRateLimiter({ windowMs: 60_000, max: 60, prefix: 'webhook' }),
  (req, res) => {
    const secret = process.env['STRIPE_WEBHOOK_SECRET'];
    if (!secret) {
      res.status(503).json({ error: 'STRIPE_WEBHOOK_SECRET is not configured on the server.' });
      return;
    }
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const sig = req.headers['stripe-signature'];
    const signatureHeader = typeof sig === 'string' ? sig : undefined;

    if (!verifyStripeWebhookSignature({ rawBody, signatureHeader, secret })) {
      logStructured('warn', 'Rejected billing webhook with invalid signature');
      res.status(400).json({ error: 'Invalid webhook signature.' });
      return;
    }

    let parsed: { id?: string; type?: string };
    try {
      parsed = JSON.parse(rawBody.toString('utf8')) as { id?: string; type?: string };
    } catch {
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    if (!parsed.id || !parsed.type) {
      res.status(400).json({ error: 'Missing event id or type.' });
      return;
    }

    const isNew = markWebhookEventProcessed(parsed.id);
    logStructured('info', 'Processed verified billing webhook', {
      eventId: parsed.id,
      eventType: parsed.type,
      duplicate: !isNew,
    });
    res.status(200).json({ received: true, duplicate: !isNew, eventType: parsed.type });
  },
);

app.use(express.json({ limit: '5mb' }));

// Health & OpenAPI documentation
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'permissiondrift-api',
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/health/ready', (_req, res) => {
  res.json({
    status: 'ready',
    encryptionPersistent: isPersistentEncryptionConfigured(),
    emailConfigured: isEmailProviderConfigured(),
    billingConfigured: isBillingConfigured(),
    providers: getProviderConfigStatus().map((p) => ({
      provider: p.provider,
      configured: p.configured,
    })),
  });
});

app.get('/api/openapi.json', (_req, res) => {
  res.json(buildOpenApiDocument(getAppUrl()));
});

const apiLimiter = createRateLimiter({ windowMs: 60_000, max: 120, prefix: 'api' });

// Verify current session role (including platform admin check)
app.get('/api/auth/me', apiLimiter, requireAuth, (req: AuthRequest, res) => {
  res.json({
    uid: req.user!.uid,
    email: req.user!.email || '',
    emailVerified: Boolean(req.user!.email_verified),
    isPlatformAdmin: isPlatformAdminToken(req.user),
  });
});

// Identity provider configuration status
app.get('/api/providers/status', apiLimiter, requireAuth, (_req, res) => {
  res.json({
    providers: getProviderConfigStatus(),
    callbackUrl: getRedirectUri('/auth/callback'),
    encryptionPersistent: isPersistentEncryptionConfigured(),
    emailConfigured: isEmailProviderConfigured(),
    billingConfigured: isBillingConfigured(),
  });
});

const oauthUrlSchema = z.object({
  provider: z.enum(['ENTRA_ID', 'GOOGLE_WORKSPACE', 'OKTA']),
  orgId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  integrationId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  tenantDomain: z.string().max(200).optional().default(''),
});

// Generate OAuth 2.0 PKCE authorization URL + browser-bound CSRF cookie
app.post('/api/integrations/oauth/url', apiLimiter, requireAuth, (req: AuthRequest, res) => {
  const parsed = oauthUrlSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid integration OAuth request parameters.' });
    return;
  }

  const { state, nonce, codeChallenge } = createOAuthState({
    provider: parsed.data.provider,
    orgId: parsed.data.orgId,
    integrationId: parsed.data.integrationId,
    actorUid: req.user!.uid,
    tenantDomain: parsed.data.tenantDomain,
  });

  try {
    const { url, scopes } = buildAuthorizationUrl({
      provider: parsed.data.provider,
      state,
      codeChallenge,
      tenantDomain: parsed.data.tenantDomain,
    });

    res.cookie(STATE_COOKIE_NAME, nonce, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/auth/callback',
      maxAge: 10 * 60 * 1000,
    });

    res.json({ url, scopes, callbackUrl: getRedirectUri('/auth/callback') });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to construct OAuth authorization URL.',
    });
  }
});

// OAuth 2.0 popup callback handler (register both with and without trailing slash)
app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const errorDesc =
    typeof req.query['error_description'] === 'string' ? req.query['error_description'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const nonceCookie = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
  });

  if (error) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, { error: errorDesc || error }));
    return;
  }

  const pending = consumeOAuthState(state, nonceCookie);
  if (!pending || !code) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, { error: 'Invalid or expired OAuth state.' }));
    return;
  }

  try {
    const tokens = await exchangeAuthorizationCode({
      provider: pending.provider,
      code,
      codeVerifier: pending.codeVerifier,
      tenantDomain: pending.tenantDomain,
    });

    storeEncryptedCredentials({
      orgId: pending.orgId,
      integrationId: pending.integrationId,
      provider: pending.provider,
      tenantDomain: pending.tenantDomain,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresInSeconds: tokens.expiresIn,
      scopes: tokens.scopes,
    });

    logStructured('info', 'OAuth credentials encrypted and stored', {
      orgId: pending.orgId,
      integrationId: pending.integrationId,
      provider: pending.provider,
    });

    res.type('html').send(
      renderOAuthCallbackHtml(true, {
        integrationId: pending.integrationId,
        provider: pending.provider,
      }),
    );
  } catch (err) {
    logStructured('error', 'OAuth token exchange failed', {
      provider: pending.provider,
      reason: err instanceof Error ? err.message : 'exchange_failed',
    });
    // Avoid 502/503/504 (intercepted by proxy warmup page)
    res.status(500).type('html').send(
      renderOAuthCallbackHtml(false, {
        error: err instanceof Error ? err.message : 'OAuth token exchange failed.',
      }),
    );
  }
});

// Check credential vault status (returns metadata only; never tokens)
app.get('/api/integrations/:integrationId/status', apiLimiter, requireAuth, (req: AuthRequest, res) => {
  const orgId = typeof req.query['orgId'] === 'string' ? req.query['orgId'] : '';
  const integrationId = req.params['integrationId'] || '';
  if (!/^[a-zA-Z0-9_\-]+$/.test(orgId) || !/^[a-zA-Z0-9_\-]+$/.test(integrationId)) {
    res.status(400).json({ error: 'Invalid organization or integration identifier.' });
    return;
  }
  res.json(getCredentialMeta(orgId, integrationId));
});

const integrationActionSchema = z.object({
  orgId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
});

// Sync real identity provider inventory
app.post('/api/integrations/:integrationId/sync', apiLimiter, requireAuth, async (req: AuthRequest, res) => {
  const parsed = integrationActionSchema.safeParse(req.body);
  const integrationId = req.params['integrationId'] || '';
  if (!parsed.success || !/^[a-zA-Z0-9_\-]+$/.test(integrationId)) {
    res.status(400).json({ error: 'Invalid sync request.' });
    return;
  }

  let creds = null;
  try {
    creds = getDecryptedCredentials(parsed.data.orgId, integrationId);
  } catch (err) {
    res.status(409).json({
      error: err instanceof Error ? err.message : 'Unable to decrypt stored credentials.',
      code: 'DECRYPTION_FAILED',
    });
    return;
  }

  if (!creds) {
    res.status(409).json({
      error: 'No active OAuth session found in the encrypted vault. Connect the provider first.',
      code: 'NOT_CONNECTED',
    });
    return;
  }

  // Automatic token refresh if expired or within 2 minutes of expiry
  if (creds.expiresAtIso && Date.parse(creds.expiresAtIso) - Date.now() < 120_000 && creds.refreshToken) {
    try {
      const refreshed = await refreshProviderToken({
        provider: creds.provider,
        refreshToken: creds.refreshToken,
        tenantDomain: creds.tenantDomain,
      });
      storeEncryptedCredentials({
        orgId: parsed.data.orgId,
        integrationId,
        provider: creds.provider,
        tenantDomain: creds.tenantDomain,
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
        expiresInSeconds: refreshed.expiresIn,
        scopes: refreshed.scopes,
      });
      creds.accessToken = refreshed.accessToken;
    } catch (err) {
      res.status(409).json({
        error: err instanceof Error ? err.message : 'OAuth token expired and refresh failed.',
        code: 'REFRESH_REQUIRED',
      });
      return;
    }
  }

  try {
    const snapshot = await syncProviderInventory({
      provider: creds.provider,
      accessToken: creds.accessToken,
      tenantDomain: creds.tenantDomain,
    });
    const contentHash = computeCanonicalHash(snapshot);
    res.json({
      snapshot,
      contentHash,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    logStructured('error', 'Provider synchronization failed', {
      orgId: parsed.data.orgId,
      integrationId,
      provider: creds.provider,
      reason: err instanceof Error ? err.message : 'sync_error',
    });
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Provider API synchronization failed.',
    });
  }
});

// Explicit token refresh endpoint
app.post('/api/integrations/:integrationId/refresh', apiLimiter, requireAuth, async (req: AuthRequest, res) => {
  const parsed = integrationActionSchema.safeParse(req.body);
  const integrationId = req.params['integrationId'] || '';
  if (!parsed.success || !/^[a-zA-Z0-9_\-]+$/.test(integrationId)) {
    res.status(400).json({ error: 'Invalid refresh request.' });
    return;
  }

  const creds = getDecryptedCredentials(parsed.data.orgId, integrationId);
  if (!creds?.refreshToken) {
    res.status(409).json({ error: 'No refresh token available. Reconnect the provider.' });
    return;
  }

  try {
    const refreshed = await refreshProviderToken({
      provider: creds.provider,
      refreshToken: creds.refreshToken,
      tenantDomain: creds.tenantDomain,
    });
    const meta = storeEncryptedCredentials({
      orgId: parsed.data.orgId,
      integrationId,
      provider: creds.provider,
      tenantDomain: creds.tenantDomain,
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      expiresInSeconds: refreshed.expiresIn,
      scopes: refreshed.scopes,
    });
    res.json({ ok: true, keyId: meta.keyId, tokenExpiresAt: meta.tokenExpiresAt });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Token refresh failed.',
    });
  }
});

// Revoke token at provider & purge vault entry
app.post('/api/integrations/:integrationId/revoke', apiLimiter, requireAuth, async (req: AuthRequest, res) => {
  const parsed = integrationActionSchema.safeParse(req.body);
  const integrationId = req.params['integrationId'] || '';
  if (!parsed.success || !/^[a-zA-Z0-9_\-]+$/.test(integrationId)) {
    res.status(400).json({ error: 'Invalid revoke request.' });
    return;
  }

  try {
    const creds = getDecryptedCredentials(parsed.data.orgId, integrationId);
    if (creds) {
      await revokeProviderToken({
        provider: creds.provider,
        token: creds.accessToken,
        tenantDomain: creds.tenantDomain,
      }).catch((err) => {
        logStructured('warn', 'Provider remote revocation returned error', {
          provider: creds.provider,
          reason: err instanceof Error ? err.message : 'revoke_failed',
        });
      });
    }
  } finally {
    deleteEncryptedCredentials(parsed.data.orgId, integrationId);
  }
  res.json({ ok: true, disconnected: true });
});

const snapshotIdentitySchema = z.object({
  externalId: z.string().min(1).max(200),
  employeeId: z.string().max(120).optional(),
  displayName: z.string().min(1).max(200),
  email: z.string().max(254),
  principalType: z.enum(['USER', 'SERVICE_ACCOUNT', 'GUEST', 'APPLICATION']),
  privilegeLevel: z.enum(['STANDARD', 'ELEVATED', 'PRIVILEGED', 'ADMIN', 'GLOBAL_ADMIN']),
  isAdmin: z.boolean(),
  status: z.string().max(64),
  groups: z.array(z.string()).max(50),
  applications: z.array(z.string()).max(50),
  roles: z.array(z.string()).max(50),
  temporaryAccessExpiresAt: z.string().max(64).optional(),
});

const snapshotSchema = z.object({
  provider: z.enum(['ENTRA_ID', 'GOOGLE_WORKSPACE', 'OKTA']),
  externalTenantId: z.string().max(200),
  identities: z.array(snapshotIdentitySchema).max(2000),
  groups: z
    .array(
      z.object({
        externalId: z.string().max(200),
        displayName: z.string().max(200),
        description: z.string().max(500).optional(),
        memberCount: z.number().min(0),
        isPrivileged: z.boolean(),
      }),
    )
    .max(2000),
  applications: z
    .array(
      z.object({
        externalId: z.string().max(200),
        displayName: z.string().max(200),
        accessPolicy: z.string().max(200),
        securityRestrictions: z.string().max(500).optional(),
      }),
    )
    .max(2000),
});

const analyzeSchema = z.object({
  previous: snapshotSchema.nullable(),
  current: snapshotSchema,
  rules: z
    .array(
      z.object({
        code: z.string().min(2).max(64),
        name: z.string().min(2).max(140),
        changeType: z.enum([
          'NEW_ACCESS',
          'REMOVED_ACCESS',
          'ELEVATED_PRIVILEGES',
          'ADMIN_ASSIGNMENT',
          'GROUP_MEMBERSHIP_CHANGE',
          'UNEXPECTED_PERSISTENCE',
          'TEMPORARY_EXPIRATION',
        ]),
        severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
        enabled: z.boolean(),
        matchPrivilegedOnly: z.boolean(),
        matchServiceAccounts: z.boolean(),
        recommendedAction: z.string().max(500),
      }),
    )
    .max(100),
});

// Deterministic change detection & risk evaluation
app.post('/api/engine/analyze', apiLimiter, requireAuth, (req: AuthRequest, res) => {
  const parsed = analyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid drift analysis payload.' });
    return;
  }
  const changes = detectPermissionDrift({
    previous: parsed.data.previous,
    current: parsed.data.current,
  });
  const findings = evaluateRiskRules(changes, parsed.data.rules);
  res.json({
    changes,
    findings,
    contentHash: computeCanonicalHash(parsed.data.current),
    analyzedAt: new Date().toISOString(),
  });
});

// Email notification dispatch
const emailSchema = z.object({
  to: z.string().email().max(254),
  subject: z.string().min(2).max(240),
  textBody: z.string().min(2).max(4000),
});

app.post('/api/notifications/email', apiLimiter, requireAuth, async (req: AuthRequest, res) => {
  const parsed = emailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email notification payload.' });
    return;
  }
  const result = await sendAlertEmail(parsed.data);
  res.json(result);
});

// Real CSV / PDF report export
const exportSchema = z.object({
  format: z.enum(['PDF', 'CSV']),
  organizationName: z.string().min(1).max(120),
  organizationSlug: z.string().min(1).max(80),
  periodStart: z.string().min(8).max(64),
  periodEnd: z.string().min(8).max(64),
  identities: z.array(z.any()).max(2000),
  changes: z.array(z.any()).max(2000),
  findings: z.array(z.any()).max(2000),
  alerts: z.array(z.any()).max(2000),
});

app.post('/api/reports/export', apiLimiter, requireAuth, async (req: AuthRequest, res) => {
  const parsed = exportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid report export payload.' });
    return;
  }
  const exportedAt = new Date().toISOString();
  const payload = {
    organizationName: parsed.data.organizationName,
    organizationSlug: parsed.data.organizationSlug,
    periodStart: parsed.data.periodStart,
    periodEnd: parsed.data.periodEnd,
    exportedAt,
    identities: parsed.data.identities,
    changes: parsed.data.changes,
    findings: parsed.data.findings,
    alerts: parsed.data.alerts,
  };

  const safeSlug = parsed.data.organizationSlug.replace(/[^a-z0-9\-]/gi, '-').toLowerCase();

  if (parsed.data.format === 'CSV') {
    const csv = generateCsvReport(payload);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="permissiondrift-${safeSlug}-${exportedAt.slice(0, 10)}.csv"`,
    );
    res.send(csv);
    return;
  }

  try {
    const pdfBuffer = await generatePdfReport(payload);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="permissiondrift-${safeSlug}-${exportedAt.slice(0, 10)}.pdf"`,
    );
    res.send(pdfBuffer);
  } catch (err) {
    logStructured('error', 'PDF report generation failed', {
      reason: err instanceof Error ? err.message : 'pdf_error',
    });
    res.status(500).json({ error: 'Failed to generate PDF report.' });
  }
});

// Platform Administrator system observability endpoint (strictly separated)
app.get('/api/admin/system', apiLimiter, requireAuth, requirePlatformAdmin, (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    nodeVersion: process.version,
    memoryRssMb: Math.round(mem.rss / 1024 / 1024),
    memoryHeapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
    encryptionPersistent: isPersistentEncryptionConfigured(),
    emailConfigured: isEmailProviderConfigured(),
    billingConfigured: isBillingConfigured(),
    vault: listVaultStats(),
    providers: getProviderConfigStatus(),
    timestamp: new Date().toISOString(),
  });
});

// Global error fallback (never leaks stack traces)
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logStructured('error', 'Unhandled API exception', { reason: err.message });
  res.status(500).json({ error: 'Internal server error.' });
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    logStructured('info', 'PermissionDrift server listening', { port });
  });

  const shutdown = (signal: string) => {
    logStructured('info', 'Received shutdown signal, closing gracefully', { signal });
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();
