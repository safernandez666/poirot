"use client";

import { useState, useEffect, useCallback } from "react";
import type {
  Alert,
  Stats,
  Pattern,
  Source,
  TimelineEntry,
  TheHiveCase,
  ScanHistoryEntry,
  ScanEvent,
} from "@/types";

const API_BASE = "/api";

async function fetcher<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) {
    throw new Error(`API error: ${res.status}`);
  }
  return res.json();
}

// Generic hook for data fetching
export function useApi<T>(url: string | null, interval?: number) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    setError(null);
    try {
      const result = await fetcher<T>(url);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    fetchData();
    if (interval && interval > 0) {
      const timer = setInterval(fetchData, interval);
      return () => clearInterval(timer);
    }
  }, [fetchData, interval]);

  return { data, loading, error, refetch: fetchData };
}

// Stats with auto-refresh
export function useStats(refreshInterval = 30000) {
  return useApi<Stats>(`${API_BASE}/stats`, refreshInterval);
}

// Alerts
export function useAlerts(
  severity?: string,
  status?: string,
  source?: string,
  latest?: boolean
) {
  const params = new URLSearchParams();
  if (severity) params.append("severity", severity);
  if (status) params.append("status", status);
  if (source) params.append("source", source);
  if (latest) params.append("latest", "true");
  const query = params.toString() ? `?${params.toString()}` : "";
  return useApi<{ alerts: Alert[]; count: number }>(`${API_BASE}/alerts${query}`, 10000);
}

// Patterns
export function usePatterns() {
  return useApi<{ patterns: Pattern[]; total_patterns: number }>(
    `${API_BASE}/patterns`
  );
}

// Timeline
export function useTimeline(days = 30) {
  return useApi<{ timeline: Record<string, TimelineEntry>; days: number }>(
    `${API_BASE}/timeline?days=${days}`
  );
}

// Sources
export function useSources() {
  return useApi<{ sources: Source[]; total: number }>(
    `${API_BASE}/config/sources`
  );
}

export function useSourcesHealth() {
  return useApi<{ sources: Source[] }>(`${API_BASE}/config/sources/health`);
}

// TheHive cases
export function useTheHiveCases(enabled: boolean = true) {
  return useApi<{ cases: TheHiveCase[] }>(
    enabled ? `${API_BASE}/thehive/cases` : null
  );
}

// TheHive status
export function useTheHiveStatus(enabled: boolean = true) {
  return useApi<{ status: string; message?: string }>(
    enabled ? `${API_BASE}/thehive/status` : null
  );
}

// Scan history
export function useScanHistory() {
  return useApi<{ scans: ScanHistoryEntry[] }>(`${API_BASE}/scanner/history`);
}

// Scan status
export function useScanStatus(pollInterval = 2000) {
  return useApi<{
    running: boolean;
    scan_id?: string;
    logs: string[];
  }>(`${API_BASE}/scanner/status`, pollInterval);
}

// Feature flags
export function useFeatures() {
  return useApi<{ thehive_enabled: boolean }>(`${API_BASE}/config/features`);
}

// Notifications
export function useNotifications() {
  return useApi<{ channels: Record<string, any> }>(
    `${API_BASE}/config/notifications`
  );
}

// Mutations
export async function updateAlertStatus(
  alertHash: string,
  status: string
) {
  return fetcher<{ message: string; thehive_updated?: boolean }>(
    `${API_BASE}/alerts/${alertHash}/status`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }
  );
}

export async function syncTheHive() {
  return fetcher<{ message: string; created: number }>(
    `${API_BASE}/thehive/sync`,
    {
      method: "POST",
    }
  );
}

export async function runScan(sources: string[] = []) {
  return fetcher<{ message: string; scan_id: string }>(
    `${API_BASE}/scanner/run`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sources }),
    }
  );
}

// SSE hook for scan events
export function useScanStream(scanId: string | null) {
  const [events, setEvents] = useState<ScanEvent[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!scanId) {
      setEvents([]);
      setConnected(false);
      return;
    }

    setEvents([]);
    setConnected(true);

    const es = new EventSource(`${API_BASE}/scanner/stream?scan_id=${scanId}`);

    es.onmessage = (e) => {
      try {
        const event: ScanEvent = JSON.parse(e.data);
        setEvents((prev) => [...prev, event]);
      } catch {
        // ignore
      }
    };

    es.onerror = () => {
      es.close();
      setConnected(false);
    };

    return () => {
      es.close();
      setConnected(false);
    };
  }, [scanId]);

  return { events, connected };
}
