export interface RuleEngineRule {
  id: string;
  ruleKey: string;
  name: string;
  kind: string;
  metric: string;
  operator: string;
  thresholdValue: number;
  durationMinutes?: number;
  cooldownMinutes?: number;
  isEnabled: boolean;
}

export interface RuleState {
  ruleKey: string;
  ruleName: string;
  alertActive: boolean;
  windowStartUtc?: string;
  lastTriggeredAtUtc?: string;
  updatedAtUtc: string;

  minutesInCondition?: number;
  cooldownRemainingMinutes?: number;
}

export interface RuleMetadata {
  ruleKind: string;
  description: string;
  behavior: string;
}