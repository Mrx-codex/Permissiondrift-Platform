import type { RiskRule, Severity } from '../../src/types/domain.ts';
import type { DetectedChange } from './driftEngine.ts';

export interface EvaluatedFinding {
  ruleCode: string;
  provider: DetectedChange['provider'];
  affectedIdentity: string;
  affectedResource: string;
  previousPermission: string;
  currentPermission: string;
  severity: Severity;
  explanation: string;
  recommendedAction: string;
  changeTimestamp: string;
}

export function evaluateRiskRules(
  changes: DetectedChange[],
  rules: Array<Pick<RiskRule, 'code' | 'name' | 'changeType' | 'severity' | 'enabled' | 'matchPrivilegedOnly' | 'matchServiceAccounts' | 'recommendedAction'>>,
): EvaluatedFinding[] {
  const activeRules = rules.filter((r) => r.enabled);
  const findings: EvaluatedFinding[] = [];
  const timestamp = new Date().toISOString();

  for (const change of changes) {
    for (const rule of activeRules) {
      if (rule.changeType !== change.changeType) continue;
      if (rule.matchPrivilegedOnly && !change.isPrivileged) continue;
      if (rule.matchServiceAccounts && !change.isServiceAccount) continue;

      findings.push({
        ruleCode: rule.code,
        provider: change.provider,
        affectedIdentity: change.identityDisplayName,
        affectedResource: change.resourceName,
        previousPermission: change.previousPermission,
        currentPermission: change.currentPermission,
        severity: rule.severity,
        explanation: `Rule "${rule.name}" matched ${change.changeType} on ${change.resourceType.toLowerCase()} "${change.resourceName}" for ${change.identityDisplayName} (${change.previousPermission} -> ${change.currentPermission}).`,
        recommendedAction:
          rule.recommendedAction ||
          'Review change authorization ticket and confirm least-privilege alignment with the resource owner.',
        changeTimestamp: timestamp,
      });
    }
  }

  return findings;
}
