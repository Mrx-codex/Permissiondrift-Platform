export interface EmailDispatchResult {
  status: 'SENT' | 'UNCONFIGURED' | 'FAILED';
  errorMessage?: string;
}

export function isEmailProviderConfigured(): boolean {
  return Boolean(process.env['RESEND_API_KEY'] && process.env['ALERT_EMAIL_FROM']);
}

export async function sendAlertEmail(input: {
  to: string;
  subject: string;
  textBody: string;
}): Promise<EmailDispatchResult> {
  const apiKey = process.env['RESEND_API_KEY'];
  const from = process.env['ALERT_EMAIL_FROM'];

  if (!apiKey || !from) {
    return {
      status: 'UNCONFIGURED',
      errorMessage: 'RESEND_API_KEY and ALERT_EMAIL_FROM must be configured to deliver email alerts.',
    };
  }

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        text: input.textBody,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return {
        status: 'FAILED',
        errorMessage: `Email provider returned HTTP ${resp.status}: ${errText.slice(0, 200)}`,
      };
    }
    return { status: 'SENT' };
  } catch (err) {
    return {
      status: 'FAILED',
      errorMessage: err instanceof Error ? err.message : 'Email delivery error.',
    };
  }
}
