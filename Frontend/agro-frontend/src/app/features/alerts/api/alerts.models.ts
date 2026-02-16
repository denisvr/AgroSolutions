export type AlertsApiSeverity = 'Info' | 'Warning' | 'Critical';

export interface AlertResponse {
  id: string;
  fieldId: string;
  type: string;
  severity: string; // backend retorna string do enum (ex "Warning")
  message: string;
  triggeredAtUtc: string; // ISO
  resolvedAtUtc: string | null; // ISO ou null
}

export interface ActiveAlertItem {
  id: string;
  type: string;
  severity: string;
  message: string;
  triggeredAtUtc: string;
}

export interface FieldStatusResponse {
  fieldId: string;
  status: string;
  lastSoilMoisturePercent: number | null;
  lastReadingAtUtc: string | null;
  updatedAtUtc: string;
  activeAlerts: ActiveAlertItem[];
}

export interface ResolveResponse {
  resolvedCount: number;
  resolvedAtUtc: string;
}
