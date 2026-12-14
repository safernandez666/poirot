"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import type { Alert, Stats, Pattern, PatternConfig, Source, TimelineEntry, TheHiveCase, ScannerStatus, NotificationChannel, OllamaConfig, SchedulerJob, ScanHistoryEntry, ScanEvent, Report, SystemInfo } from "@/types";
import { getValidToken } from "@/lib/keycloak";
import { toast } from "sonner";

const API_BASE = "/api";

async function fetcher<T>(url: string, options?: RequestInit): Promise<T> {
  const token = await getValidToken();
  const headers: Record<string, string> = {
    ...(options?.headers as Record<string, string>),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(url, { cache: "no-store", ...options, headers });
  if (!res.ok) {
    if (res.status === 401) {
      // Token expired or invalid - redirect to login
      toast.error("Session expired. Please log in again.");
      // Give toast time to show before redirect
      setTimeout(() => {
        window.location.href = "/";
      }, 1500);
      throw new Error("API error: 401 Unauthorized");
    }
    if (res.status === 403) {
      toast.error("You don't have permission to perform this action");
    }
    // Try to extract error message from API response body
    let apiMessage = '';
    try {
      const errorBody = await res.json();
      apiMessage = errorBody?.error || errorBody?.message || '';
    } catch {
      // Response body not JSON — ignore
    }
    throw new Error(apiMessage || `API error: ${res.status}`);
  }
  return res.json();
}

// Generic hook for data fetching
export function useApi<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const urlRef = useRef(url);
  const hasDataRef = useRef(false);
  urlRef.current = url; // sync ref on every render

  const fetchData = useCallback(async () => {
    const currentUrl = urlRef.current;
    if (!currentUrl) { setLoading(false); return; }
    if (!hasDataRef.current) setLoading(true); // only show skeleton on first load
    setError(null);
    try {
      const result = await fetcher<T>(currentUrl);
      setData(result);
      hasDataRef.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []); // stable — reads url from ref

  useEffect(() => {
    hasDataRef.current = false; // reset on url change so new URL shows skeleton
    fetchData();
  }, [url, fetchData]); // fetchData is stable, so only re-runs when url changes

  return { data, loading, error, refetch: fetchData };
}

// Feature flags
export function useFeatures() {
  return useApi<{ thehive_enabled: boolean }>(`${API_BASE}/config/features`);
}

// Specific hooks
export function useStats() {
  return useApi<Stats>(`${API_BASE}/stats`);
}

export function useAlerts(
  severity?: string,
  status?: string,
  source?: string,
  latest?: boolean,
  minConfidence?: number
) {
  const params = new URLSearchParams();
  if (severity) params.append("severity", severity);
  if (status) params.append("status", status);
  if (source) params.append("source", source);
  if (latest) params.append("latest", "true");
  if (minConfidence !== undefined && minConfidence > 0) {
    params.append("min_confidence", minConfidence.toString());
  }
  const query = params.toString() ? `?${params.toString()}` : "";
  return useApi<{ alerts: Alert[]; count: number }>(`${API_BASE}/alerts${query}`);
}

export function usePatterns() {
  return useApi<{ patterns: Pattern[]; total_patterns: number }>(`${API_BASE}/patterns`);
}

export function useConfigPatterns() {
  return useApi<{ patterns: PatternConfig[]; total: number }>(`${API_BASE}/config/patterns`);
}

export function useTimeline(days = 30) {
  return useApi<{ timeline: Record<string, TimelineEntry>; days: number }>(
    `${API_BASE}/timeline?days=${days}`
  );
}

export function useSources() {
  return useApi<{ sources: Source[]; total: number }>(`${API_BASE}/config/sources`);
}

export function useSourcesHealth() {
  return useApi<{ sources: Source[] }>(`${API_BASE}/config/sources/health`);
}

export function useTheHiveCases(enabled: boolean = true) {
  return useApi<{ cases: TheHiveCase[] }>(enabled ? `${API_BASE}/thehive/cases` : null);
}

export function useTheHiveStatus(enabled: boolean = true) {
  return useApi<{ status: string; code?: number; message?: string }>(enabled ? `${API_BASE}/thehive/status` : null);
}

export function useScannerStatus() {
  return useApi<ScannerStatus>(`${API_BASE}/scanner/status`);
}

export function useScanStatus(interval?: number) {
  const [data, setData] = useState<ScannerStatus | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const result = await fetcher<ScannerStatus>(`${API_BASE}/scanner/status`);
      setData(result);
    } catch {}
  }, []);

  useEffect(() => {
    fetchData();
    // Clear any previous interval before creating a new one
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (interval) {
      intervalRef.current = setInterval(fetchData, interval);
    }
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [fetchData, interval]);

  return { data, refetch: fetchData };
}

export function useScanStream(scanId: string | null, onStreamEnd?: () => void) {
  const [events, setEvents] = useState<ScanEvent[]>([]);
  const [connected, setConnected] = useState(false);
  // Stable ref so onerror closure always sees the latest callback
  const onStreamEndRef = useRef(onStreamEnd);
  onStreamEndRef.current = onStreamEnd;

  useEffect(() => {
    if (!scanId) {
      setEvents([]);
      setConnected(false);
      return;
    }

    setEvents([]);
    let cancelled = false;
    let es: EventSource | null = null;

    // EventSource can't send Authorization headers. Exchange the JWT for a
    // single-use, short-lived stream ticket so the token never goes in a URL.
    fetcher<{ ticket: string }>(`${API_BASE}/scanner/stream-ticket`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scan_id: scanId }),
    }).catch(() => null).then((res) => {
      if (cancelled) return;
      if (!res?.ticket) {
        onStreamEndRef.current?.();
        return;
      }
      const params = new URLSearchParams({ scan_id: scanId, ticket: res.ticket });
      es = new EventSource(`${API_BASE}/scanner/stream?${params}`);

      es.onopen = () => setConnected(true);

      es.onmessage = (e) => {
        try {
          const event = JSON.parse(e.data) as ScanEvent;
          setEvents((prev) => [...prev, event]);
        } catch {}
      };

      es.onerror = () => {
        setConnected(false);
        es?.close();
        onStreamEndRef.current?.();
      };
    });

    return () => {
      cancelled = true;
      es?.close();
      setConnected(false);
    };
  }, [scanId]);

  return { events, connected };
}

export function useScanHistory(pollInterval?: number) {
  const [data, setData] = useState<{ scans: ScanHistoryEntry[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    setError(null);
    try {
      const result = await fetcher<{ scans: ScanHistoryEntry[] }>(`${API_BASE}/scanner/history`);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(true);
    
    // Set up polling if interval is provided
    if (pollInterval && pollInterval > 0) {
      intervalRef.current = setInterval(() => {
        fetchData(false);
      }, pollInterval);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [fetchData, pollInterval]);

  return { data, loading, error, refetch: () => fetchData(true) };
}

export function useSystemInfo() {
  return useApi<SystemInfo>(`${API_BASE}/system/info`);
}

// Keycloak realm
export function useKeycloakRealm() {
  return useApi<{ ssl_required: string; brute_force_protected: boolean }>(`${API_BASE}/auth/keycloak/realm`);
}

export async function updateKeycloakRealm(config: { ssl_required: string }) {
  return fetcher<{ message: string; ssl_required: string }>(`${API_BASE}/auth/keycloak/realm`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
}

// Mutations
export async function runScanner() {
  return fetcher<{ 
    status: "completed" | "error" | "timeout"; 
    returncode?: number;
    stdout?: string;
    stderr?: string;
    message?: string;
  }>(`${API_BASE}/scanner/run`, {
    method: "POST",
  });
}

export async function runScan(sources: string[] = [], selectedSources?: Record<string, string[]>) {
  return fetcher<{ message: string; scan_id: string }>(`${API_BASE}/scanner/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sources, selected_sources: selectedSources }),
  });
}

export async function stopScan() {
  return fetcher<{ status: string; scan_id: string; message: string }>(`${API_BASE}/scanner/stop`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
}

export async function deleteScan(scanId: string) {
  return fetcher<{ message: string }>(`${API_BASE}/scanner/history/${scanId}`, {
    method: "DELETE",
  });
}

export async function validateNotifications() {
  return fetcher<{ valid: boolean; issues: { channel: string; issue: string; action: string }[] }>(`${API_BASE}/scanner/validate-notifications`, {
    method: "POST",
  });
}

export async function syncTheHive() {
  return fetcher<{ message: string; created: number }>(`${API_BASE}/thehive/sync`, {
    method: "POST",
  });
}

// Notifications
export function useNotifications() {
  return useApi<{ channels: Record<string, NotificationChannel> }>(`${API_BASE}/config/notifications`);
}

// Notifications status (real connectivity)
export function useNotificationsStatus() {
  return useApi<{ channels: Record<string, { status: string; enabled: boolean; message?: string }> }>(
    `${API_BASE}/notifications/status`
  );
}

export async function updateNotificationChannel(channel: string, config: NotificationChannel) {
  return fetcher<{ message: string; restart_required?: boolean }>(`${API_BASE}/config/notifications/${channel}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
}

export async function testNotificationChannel(channel: string, config: NotificationChannel) {
  return fetcher<{ status: string; error?: string }>(`${API_BASE}/config/notifications/${channel}/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
}

// Ollama
export function useOllamaConfig() {
  return useApi<OllamaConfig>(`${API_BASE}/config/ollama`);
}

export async function updateOllamaConfig(config: OllamaConfig) {
  return fetcher<{ message: string; restart_required?: boolean }>(`${API_BASE}/config/ollama`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
}

export async function fetchOllamaModels(url?: string) {
  // Use direct fetch to avoid global fetcher's 401 redirect on button clicks
  const token = await getValidToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/ollama/models`, {
    method: "POST",
    headers,
    body: JSON.stringify(url ? { url } : {}),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || `API error: ${res.status}`);
  }
  return res.json() as Promise<{ models: string[] }>;
}

// AI Provider
export function useAiStatus() {
  return useApi<{ provider: string; status: string; model?: string; message?: string; models?: string[] }>(`${API_BASE}/ai/status`);
}

export async function updateAiConfig(config: { provider?: string; enabled?: boolean; openrouter_api_key?: string; openrouter_model?: string }) {
  return fetcher<{ message: string; provider: string }>(`${API_BASE}/ai/config`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
}

export async function testOpenRouter(apiKey?: string) {
  const token = await getValidToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/openrouter/test`, {
    method: "POST",
    headers,
    body: JSON.stringify(apiKey ? { api_key: apiKey } : {}),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || `API error: ${res.status}`);
  }
  return res.json() as Promise<{ status: string; models_available?: number; error?: string }>;
}

// Scheduler
export function useSchedulerJobs() {
  return useApi<{ jobs: SchedulerJob[] }>(`${API_BASE}/scheduler/jobs`);
}

export async function createSchedulerJob(job: Omit<SchedulerJob, 'id' | 'next_run'>) {
  return fetcher<{ message: string; job: SchedulerJob }>(`${API_BASE}/scheduler/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(job),
  });
}

export async function deleteSchedulerJob(jobId: string) {
  return fetcher<{ message: string }>(`${API_BASE}/scheduler/jobs/${jobId}`, {
    method: "DELETE",
  });
}

// Reports
export function useReportsHistory() {
  return useApi<{ reports: Report[] }>(`${API_BASE}/reports`);
}

export async function generateReport(params: {
  type: string;
  format: "pdf" | "excel" | "json";
  dateRange: string;
  filters: { severities?: string[]; statuses?: string[] };
  aiAnalysis?: string;
}) {
  return fetcher<{ message: string; report_id: string; download_url?: string }>(
    `${API_BASE}/reports/generate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    }
  );
}

export async function downloadReport(reportId: string, format: string, filename: string) {
  const token = await getValidToken();
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const response = await fetch(`${API_BASE}/reports/${reportId}/download?format=${format}`, { headers });
  if (!response.ok) throw new Error("Failed to download report");
  const blob = await response.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
}

export async function deleteReport(reportId: string) {
  return fetcher<{ message: string }>(`${API_BASE}/reports/${reportId}`, {
    method: "DELETE",
  });
}

// Sources mutations
export async function addSource(type: string, name: string, config: Record<string, string>) {
  return fetcher<{ message: string }>(`${API_BASE}/config/sources`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, name, config }),
  });
}

export async function deleteSource(type: string, name: string) {
  return fetcher<{ message: string }>(`${API_BASE}/config/sources/${type}/${name}`, {
    method: "DELETE",
  });
}

export async function testSourcesHealth() {
  return fetcher<{ sources: Source[] }>(`${API_BASE}/config/sources/health`);
}

export async function editSource(type: string, name: string, config: Record<string, string>) {
  return fetcher<{ message: string }>(`${API_BASE}/config/sources/${type}/${name}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ config }),
  });
}

// Scan Snapshots
export interface ScanSnapshot {
  id: number;
  scan_id: string;
  created_at: string;
  total_alerts: number;
  by_severity: Record<string, number>;
  by_status: Record<string, number>;
  by_source: Record<string, number>;
  sources_scanned?: string;
}

export interface ScanCompareResult {
  before: {
    scan_id: string;
    created_at: string;
    total_alerts: number;
    by_severity: Record<string, number>;
  };
  after: {
    scan_id: string;
    created_at: string;
    total_alerts: number;
    by_severity: Record<string, number>;
  };
  diff: {
    total_change: number;
    severity_change: Record<string, number>;
    new_count: number;
    resolved_count: number;
    unchanged_count: number;
  };
  new_alerts: Array<{ alert_hash: string; pattern_name: string; data_source: string; location: string; severity: string; status: string; count: number }>;
  resolved_alerts: Array<{ alert_hash: string; pattern_name: string; data_source: string; location: string; severity: string; status: string; count: number }>;
  unchanged_alerts?: Array<{ alert_hash: string; pattern_name: string; data_source: string; location: string; severity: string; status: string; count: number }>;
}

export function useScanSnapshots() {
  return useApi<{ snapshots: ScanSnapshot[] }>(`${API_BASE}/scans/snapshots`);
}

// Dashboard Overview
export interface DashboardOverview {
  summary: {
    total_alerts: number;
    critical_alerts: number;
    needs_attention: number;
    fp_rate: number;
    sources_count: number;
    patterns_count: number;
  };
  trends: Array<{
    date: string;
    count: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
  }>;
  top_patterns: Array<{
    pattern_name: string;
    count: number;
    severity: string;
  }>;
  top_sources: Array<{
    data_source: string;
    count: number;
    severity: string;
  }>;
  severity_distribution: Record<string, number>;
  recent_alerts: Alert[];
}

export function useDashboardOverview() {
  return useApi<DashboardOverview>(`${API_BASE}/dashboard/overview`);
}

export function useScanCompare(beforeId: string | null, afterId: string | null) {
  const url = beforeId && afterId
    ? `${API_BASE}/scans/compare?before=${encodeURIComponent(beforeId)}&after=${encodeURIComponent(afterId)}`
    : null;
  return useApi<ScanCompareResult>(url);
}

export async function generateAiAnalysis(params: {
  type: string;
  dateRange: string;
  filters: { severities?: string[]; statuses?: string[] };
  stats: Record<string, unknown>;
  alerts: unknown[];
}) {
  return fetcher<{
    analysis: string;
    model: string;
    duration_ms: number;
    prompt_tokens?: number;
    completion_tokens?: number;
  }>(`${API_BASE}/reports/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
}
