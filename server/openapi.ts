export function buildOpenApiDocument(appUrl: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'PermissionDrift API',
      version: '1.0.0',
      description:
        'Multi-tenant cybersecurity SaaS API for identity permission drift monitoring, deterministic change detection, risk evaluation, alert dispatch, OAuth 2.0 provider adapters, and compliance reporting.',
    },
    servers: [{ url: appUrl || 'http://localhost:3000' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Firebase ID token issued to a verified user.',
        },
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      '/api/health': {
        get: {
          summary: 'Liveness health check',
          security: [],
          responses: { '200': { description: 'Service is healthy.' } },
        },
      },
      '/api/health/ready': {
        get: {
          summary: 'Readiness check including external credential readiness',
          security: [],
          responses: { '200': { description: 'Readiness status.' } },
        },
      },
      '/api/providers/status': {
        get: {
          summary: 'List supported identity providers and server-side OAuth configuration status',
          responses: { '200': { description: 'Provider status list.' } },
        },
      },
      '/api/integrations/oauth/url': {
        post: {
          summary: 'Generate OAuth 2.0 PKCE authorization URL with CSRF state cookie',
          responses: {
            '200': { description: 'Authorization URL returned.' },
            '400': { description: 'Invalid input or unconfigured provider.' },
          },
        },
      },
      '/auth/callback': {
        get: {
          summary: 'OAuth 2.0 popup callback endpoint (exchanges code & encrypts tokens at rest)',
          security: [],
          responses: {
            '200': { description: 'Minimal postMessage HTML callback.' },
            '400': { description: 'Invalid state or provider error.' },
          },
        },
      },
      '/api/integrations/{integrationId}/status': {
        get: {
          summary: 'Check encrypted credential vault state for an integration (never returns tokens)',
          responses: { '200': { description: 'Credential metadata.' } },
        },
      },
      '/api/integrations/{integrationId}/sync': {
        post: {
          summary: 'Synchronize live inventory from the connected identity provider API',
          responses: {
            '200': { description: 'Normalized provider snapshot and canonical SHA-256 hash.' },
            '409': { description: 'Provider not connected or credentials expired.' },
          },
        },
      },
      '/api/integrations/{integrationId}/refresh': {
        post: {
          summary: 'Refresh OAuth 2.0 access token using encrypted refresh token',
          responses: { '200': { description: 'Token refreshed.' } },
        },
      },
      '/api/integrations/{integrationId}/revoke': {
        post: {
          summary: 'Revoke OAuth token at provider and purge encrypted vault entry',
          responses: { '200': { description: 'Integration disconnected and revoked.' } },
        },
      },
      '/api/engine/analyze': {
        post: {
          summary: 'Run deterministic diff detection and configurable risk rule evaluation',
          responses: { '200': { description: 'Detected changes and evidence-backed findings.' } },
        },
      },
      '/api/notifications/email': {
        post: {
          summary: 'Dispatch alert email via configured email provider',
          responses: { '200': { description: 'Dispatch result (SENT, UNCONFIGURED, or FAILED).' } },
        },
      },
      '/api/reports/export': {
        post: {
          summary: 'Generate real CSV or binary PDF compliance report',
          responses: { '200': { description: 'File download stream (text/csv or application/pdf).' } },
        },
      },
      '/api/billing/webhook': {
        post: {
          summary: 'Stripe-compatible HMAC-SHA256 verified billing webhook endpoint',
          security: [],
          responses: {
            '200': { description: 'Webhook accepted idempotently.' },
            '400': { description: 'Invalid signature or payload.' },
          },
        },
      },
      '/api/admin/system': {
        get: {
          summary: 'Platform administrator system health and runtime observability metrics',
          responses: {
            '200': { description: 'System telemetry.' },
            '403': { description: 'Platform administrator privileges required.' },
          },
        },
      },
    },
  };
}
