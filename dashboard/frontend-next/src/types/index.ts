export interface Alert {
  id: number;
  alert_hash: string;
  pattern_name: string;
  data_source: string;
  location: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'NEW' | 'SENT' | 'ACKNOWLEDGED' | 'FALSE_POSITIVE' | 'REOPENED' | 'CLOSED';
  first_seen: string;
  last_seen: string;
  count: number;
  confidence?: number; // 0.0-1.0
  thehive_case_id?: string;
  thehive_status?: string;
  reopen_count: number;
  notes?: string;
  resolution_status?: 'TRUE_POSITIVE' | 'FALSE_POSITIVE';
}

export interface Stats {
  total_alerts: number;
  by_severity: Record<string, number>;
  by_status: Record<string, number>;
  by_source: Record<string, number>;
  source_names?: Record<string, string[]>;
  critical_pending: number;
  reopened_alerts: number;
  total_reopens: number;
  thehive_stats: Record<string, number>;
  // KPIs avanzados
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

export interface PatternConfig {
  name: string;
  regex: string;
  severity: string;
  category: string;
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

export interface ScannerStatus {
  running: boolean;
  scan_id?: string;
  error?: string;
}

export interface ScanEvent {
  type: 'start' | 'scan_source' | 'scan_progress' | 'finding' | 'notify' | 'summary' | 'done' | 'error' | 'thehive_start' | 'thehive_done' | 'stopped';
  timestamp?: string;
  // start
  scan_id?: string;
  sources?: string[];
  // scan_source / finding
  source?: string;
  // finding
  pattern?: string;
  severity?: string;
  location?: string;
  is_new?: boolean;
  is_reopen?: boolean;
  // notify
  channel?: string;
  status?: string;
  // summary
  total?: number;
  new?: number;
  duration?: number;
  // error
  message?: string;
  // thehive_done
  cases?: number;
  error?: string;
}

export interface OllamaConfig {
  enabled: boolean;
  url: string;
  model: string;
  ai_confidence_threshold?: number;
}

export interface SchedulerJob {
  id: string;
  name: string;
  schedule_type: 'interval' | 'cron';
  interval_hours?: number;
  cron_expression?: string;
  sources: string[];
  enabled: boolean;
  next_run?: string | null;
}

export interface NotificationChannel {
  enabled: boolean;
  severity_filter: string[];
  // TheHive
  url?: string;
  api_key?: string;
  create_cases?: boolean;
  // SMTP
  host?: string;
  port?: number;
  use_tls?: boolean;
  username?: string;
  password?: string;
  from_address?: string;
  from_name?: string;
  to_addresses?: string;
  email_theme?: 'light' | 'dark_cyber';
  // Slack / Teams
  webhook_url?: string;
  // Webhook
  method?: string;
  headers?: Record<string, string>;
  // PagerDuty
  routing_key?: string;
  // Confidence filter (all channels)
  min_confidence?: number;
}

export interface ScanHistoryEntry {
  id: number;
  scan_id: string;
  status: 'running' | 'completed' | 'failed' | 'timeout' | 'error';
  sources: string[];
  started_at: string;
  completed_at?: string;
  total_findings: number;
  new_findings: number;
  duration_seconds?: number;
}

export interface SystemInfo {
  build_commit: string;
  scanner_mode: 'docker' | 'local';
  uptime_seconds: number;
  db: {
    available: boolean;
    alerts: number;
    scans: number;
  };
  containers: {
    name: string;
    status: string;
    image: string;
  }[];
}

export interface Report {
  id: string;
  type: 'executive' | 'alerts' | 'trends' | 'compliance';
  format: 'pdf' | 'excel' | 'json';
  title: string;
  created_at: string;
  status: 'completed' | 'failed';
  file_size: number;
  date_range: string;
  filters?: {
    severities?: string[];
    statuses?: string[];
  };
  download_url: string;
}
