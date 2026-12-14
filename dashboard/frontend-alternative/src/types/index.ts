export interface Alert {
  id: number;
  alert_hash: string;
  pattern_name: string;
  data_source: string;
  location: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  status: "NEW" | "SENT" | "ACKNOWLEDGED" | "FALSE_POSITIVE" | "REOPENED" | "CLOSED";
  first_seen: string;
  last_seen: string;
  count: number;
  thehive_case_id?: string;
  thehive_status?: string;
  reopen_count: number;
  notes?: string;
}

export interface Stats {
  total_alerts: number;
  by_severity: Record<string, number>;
  by_status: Record<string, number>;
  by_source: Record<string, number>;
  critical_pending: number;
  reopened_alerts: number;
  total_reopens: number;
  thehive_stats: Record<string, number>;
  risk_score: number;
  remediation_rate: number;
  mttr_hours: number;
  top_patterns: { name: string; count: number }[];
  timestamp: string;
}

export interface Pattern {
  pattern_name: string;
  severity: string;
  total_count: number;
  new_count: number;
}

export interface Source {
  type: string;
  name: string;
  config: Record<string, unknown>;
  status?: string;
  message?: string;
}

export interface TimelineEntry {
  date: string;
  CRITICAL?: number;
  HIGH?: number;
  MEDIUM?: number;
  LOW?: number;
}

export interface TheHiveCase {
  _id: string;
  title: string;
  description?: string;
  severity: number;
  status: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ScanHistoryEntry {
  id: number;
  scan_id: string;
  status: "running" | "completed" | "failed" | "timeout" | "error";
  sources: string[];
  started_at: string;
  completed_at?: string;
  total_findings: number;
  new_findings: number;
  duration_seconds?: number;
}

export interface ScanEvent {
  type: "start" | "scan_source" | "finding" | "notify" | "summary" | "done" | "error";
  timestamp?: string;
  sources?: string[];
  source?: string;
  pattern?: string;
  severity?: string;
  location?: string;
  is_new?: boolean;
  is_reopen?: boolean;
  channel?: string;
  status?: string;
  reason?: string;
  cases_created?: number;
  total?: number;
  new?: number;
  duration?: number;
  message?: string;
}

export interface NotificationChannel {
  enabled: boolean;
  severity_filter: string[];
  url?: string;
  api_key?: string;
  host?: string;
  port?: number;
  webhook_url?: string;
}
