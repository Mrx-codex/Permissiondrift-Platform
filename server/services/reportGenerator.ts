import PDFDocument from 'pdfkit';
import type {
  AlertRecord,
  IdentityRecord,
  PermissionChange,
  SecurityFinding,
} from '../../src/types/domain.ts';

export interface ReportPayload {
  organizationName: string;
  organizationSlug: string;
  periodStart: string;
  periodEnd: string;
  exportedAt: string;
  identities: IdentityRecord[];
  changes: PermissionChange[];
  findings: SecurityFinding[];
  alerts: AlertRecord[];
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  // Guard against spreadsheet formula injection
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function generateCsvReport(payload: ReportPayload): string {
  const lines: string[] = [];
  lines.push(['Section', 'Organization', 'Period Start', 'Period End', 'Exported At'].map(escapeCsvCell).join(','));
  lines.push(
    ['METADATA', payload.organizationName, payload.periodStart, payload.periodEnd, payload.exportedAt]
      .map(escapeCsvCell)
      .join(','),
  );
  lines.push('');

  lines.push(
    ['Section', 'Provider', 'Identity', 'Email', 'Type', 'Privilege Level', 'Admin', 'Status']
      .map(escapeCsvCell)
      .join(','),
  );
  for (const id of payload.identities) {
    lines.push(
      ['IDENTITY', id.provider, id.displayName, id.email, id.principalType, id.privilegeLevel, id.isAdmin ? 'YES' : 'NO', id.status]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  lines.push('');

  lines.push(
    ['Section', 'Provider', 'Change Type', 'Identity', 'Resource', 'Previous', 'Current']
      .map(escapeCsvCell)
      .join(','),
  );
  for (const c of payload.changes) {
    lines.push(
      ['CHANGE', c.provider, c.changeType, c.identityDisplayName, c.resourceName, c.previousPermission, c.currentPermission]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  lines.push('');

  lines.push(
    ['Section', 'Severity', 'Rule', 'Provider', 'Affected Identity', 'Resource', 'Explanation', 'Recommended Action']
      .map(escapeCsvCell)
      .join(','),
  );
  for (const f of payload.findings) {
    lines.push(
      ['FINDING', f.severity, f.ruleCode, f.provider, f.affectedIdentity, f.affectedResource, f.explanation, f.recommendedAction]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  lines.push('');

  lines.push(
    ['Section', 'Severity', 'Status', 'Title', 'Affected Identity', 'Assigned To', 'Acknowledged By']
      .map(escapeCsvCell)
      .join(','),
  );
  for (const a of payload.alerts) {
    lines.push(
      ['ALERT', a.severity, a.status, a.title, a.affectedIdentity, a.assignedTo || '', a.acknowledgedBy || '']
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return lines.join('\r\n');
}

export function generatePdfReport(payload: ReportPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(20).fillColor('#0f172a').text('PermissionDrift Security Report');
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor('#475569').text(`Organization: ${payload.organizationName} (${payload.organizationSlug})`);
    doc.text(`Reporting Period: ${payload.periodStart} to ${payload.periodEnd}`);
    doc.text(`Exported At: ${payload.exportedAt}`);
    doc.moveDown(1);

    doc.fontSize(13).fillColor('#0f172a').text('Executive Summary');
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor('#334155');
    doc.text(`Monitored Identities: ${payload.identities.length}`);
    doc.text(`Administrator Accounts: ${payload.identities.filter((i) => i.isAdmin).length}`);
    doc.text(`Detected Permission Changes: ${payload.changes.length}`);
    doc.text(`Security Findings: ${payload.findings.length}`);
    doc.text(`Alerts Recorded: ${payload.alerts.length}`);
    doc.moveDown(1);

    doc.fontSize(13).fillColor('#0f172a').text('Security Findings');
    doc.moveDown(0.3);
    if (payload.findings.length === 0) {
      doc.fontSize(10).fillColor('#64748b').text('No security findings recorded for this reporting period.');
    } else {
      for (const f of payload.findings.slice(0, 100)) {
        doc.fontSize(10).fillColor('#0f172a').text(`[${f.severity}] ${f.ruleCode} — ${f.affectedIdentity}`);
        doc.fontSize(9).fillColor('#334155').text(`Resource: ${f.affectedResource} | Provider: ${f.provider}`);
        doc.text(`Change: ${f.previousPermission} -> ${f.currentPermission}`);
        doc.text(`Action: ${f.recommendedAction}`);
        doc.moveDown(0.5);
      }
    }

    doc.moveDown(0.8);
    doc.fontSize(13).fillColor('#0f172a').text('Permission Change History');
    doc.moveDown(0.3);
    if (payload.changes.length === 0) {
      doc.fontSize(10).fillColor('#64748b').text('No permission changes recorded for this reporting period.');
    } else {
      for (const c of payload.changes.slice(0, 120)) {
        doc.fontSize(9).fillColor('#334155').text(
          `${c.provider} | ${c.changeType} | ${c.identityDisplayName} | ${c.resourceName}: ${c.previousPermission} -> ${c.currentPermission}`,
        );
      }
    }

    doc.moveDown(0.8);
    doc.fontSize(13).fillColor('#0f172a').text('Alert History');
    doc.moveDown(0.3);
    if (payload.alerts.length === 0) {
      doc.fontSize(10).fillColor('#64748b').text('No alerts recorded for this reporting period.');
    } else {
      for (const a of payload.alerts.slice(0, 100)) {
        doc.fontSize(9).fillColor('#334155').text(
          `[${a.severity}] ${a.status} — ${a.title} (${a.affectedIdentity})${a.assignedTo ? ` | Assigned: ${a.assignedTo}` : ''}`,
        );
      }
    }

    doc.end();
  });
}
