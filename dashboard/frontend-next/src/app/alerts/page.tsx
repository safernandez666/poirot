"use client";

import { useState, useCallback } from "react";
import { useAlerts, useFeatures, useSources } from "@/hooks/use-api";
import type { Alert } from "@/types";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Filter, RotateCcw, MoreHorizontal, CheckCircle2, XCircle, EyeOff, ExternalLink, Database, Cloud } from "lucide-react";
import { toast } from "sonner";

const SEVERITIES = [
  { value: "ALL",      label: "All severities" },
  { value: "CRITICAL", label: "Critical" },
  { value: "HIGH",     label: "High" },
  { value: "MEDIUM",   label: "Medium" },
  { value: "LOW",      label: "Low" },
];

const STATUSES = [
  { value: "ALL",            label: "All statuses" },
  { value: "NEW",            label: "New" },
  { value: "SENT",           label: "Sent" },
  { value: "ACKNOWLEDGED",   label: "Acknowledged" },
  { value: "REOPENED",       label: "Reopened" },
  { value: "CLOSED",         label: "Closed" },
  { value: "FALSE_POSITIVE", label: "False Positive" },
];

const STATUS_META: Record<string, { label: string; variant: "status_new" | "status_sent" | "status_acknowledged" | "status_reopened" | "status_closed" | "status_false_positive" }> = {
  NEW:            { label: "NEW",            variant: "status_new" },
  SENT:           { label: "SENT",           variant: "status_sent" },
  ACKNOWLEDGED:   { label: "ACKNOWLEDGED",   variant: "status_acknowledged" },
  REOPENED:       { label: "REOPENED",       variant: "status_reopened" },
  CLOSED:         { label: "CLOSED",         variant: "status_closed" },
  FALSE_POSITIVE: { label: "FALSE POSITIVE", variant: "status_false_positive" },
};

function severityVariant(s: string) {
  switch (s) {
    case "CRITICAL": return "critical" as const;
    case "HIGH":     return "high" as const;
    case "MEDIUM":   return "medium" as const;
    default:         return "low" as const;
  }
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

// ─── Action Menu ──────────────────────────────────────────────────────────────

interface ActionMenuProps {
  alert: Alert;
  thehiveEnabled: boolean;
  onUpdate: (hash: string, status: string) => void;
}

function ActionMenu({ alert, thehiveEnabled, onUpdate }: ActionMenuProps) {
  const [busy, setBusy] = useState(false);

  const act = useCallback(async (status: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/alerts/${alert.alert_hash}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      onUpdate(alert.alert_hash, status);
      const label = STATUS_META[status]?.label ?? status;
      const suffix = data.thehive_updated ? " · synced to TheHive" : "";
      toast.success(`Alert marked as ${label}${suffix}`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }, [alert.alert_hash, onUpdate]);

  const isFinal = alert.status === "CLOSED" || alert.status === "FALSE_POSITIVE";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-7 w-7" disabled={busy}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="text-xs">Set status</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="gap-2 text-green-600"
          disabled={alert.status === "ACKNOWLEDGED"}
          onClick={() => act("ACKNOWLEDGED")}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Accept
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-2 text-purple-600"
          disabled={alert.status === "FALSE_POSITIVE"}
          onClick={() => act("FALSE_POSITIVE")}
        >
          <XCircle className="h-3.5 w-3.5" />
          False Positive
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-2 text-muted-foreground"
          disabled={alert.status === "CLOSED"}
          onClick={() => act("CLOSED")}
        >
          <EyeOff className="h-3.5 w-3.5" />
          Ignore
        </DropdownMenuItem>
        {!isFinal && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="gap-2"
              disabled={alert.status === "NEW"}
              onClick={() => act("NEW")}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reopen
            </DropdownMenuItem>
          </>
        )}
        {thehiveEnabled && alert.thehive_case_id && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="gap-2 text-xs text-muted-foreground"
              onClick={() => window.open(`/cases`, "_self")}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              View in Cases
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AlertsPage() {
  const [severity, setSeverity] = useState("ALL");
  const [status, setStatus]     = useState("ALL");
  const [source, setSource]     = useState("ALL");
  const { data: features } = useFeatures();
  const { data: sourcesData } = useSources();
  const thehiveEnabled = features?.thehive_enabled ?? false;

  const sourceTypes = Array.from(new Set((sourcesData?.sources ?? []).map((s) => s.type)));

  const { data, loading, refetch } = useAlerts(
    severity !== "ALL" ? severity : undefined,
    status !== "ALL" ? status : undefined,
    source !== "ALL" ? source : undefined
  );

  // Optimistic status overrides — only patch status, don't replace the full list
  const [optimisticStatuses, setOptimisticStatuses] = useState<Record<string, string>>({});

  const alerts: Alert[] = (data?.alerts ?? []).map((a) =>
    optimisticStatuses[a.alert_hash]
      ? { ...a, status: optimisticStatuses[a.alert_hash] as Alert["status"] }
      : a
  );

  const handleUpdate = useCallback((hash: string, newStatus: string) => {
    setOptimisticStatuses((prev) => ({ ...prev, [hash]: newStatus }));
  }, []);

  const handleRefetch = () => {
    setOptimisticStatuses({});
    refetch();
  };

  function resetFilters() {
    setSeverity("ALL"); setStatus("ALL"); setSource("ALL");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Alerts</h1>
          <p className="text-muted-foreground text-sm">Sensitive data findings across all sources</p>
        </div>
        <Button variant="outline" size="sm" onClick={handleRefetch} title="Refresh">
          <RotateCcw className="h-4 w-4" />
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">Filter by:</span>
            </div>
            <Select value={severity} onValueChange={(v) => { setSeverity(v); setOptimisticStatuses({}); }}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Severity" />
              </SelectTrigger>
              <SelectContent>
                {SEVERITIES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={(v) => { setStatus(v); setOptimisticStatuses({}); }}>
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {sourceTypes.length > 0 && (
              <Select value={source} onValueChange={(v) => { setSource(v); setOptimisticStatuses({}); }}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Source" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All sources</SelectItem>
                  {sourceTypes.map((t) => (
                    <SelectItem key={t} value={t}>{t.toUpperCase()}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {(severity !== "ALL" || status !== "ALL" || source !== "ALL") && (
              <Button variant="ghost" size="sm" onClick={resetFilters} className="text-muted-foreground">
                <RotateCcw className="h-3.5 w-3.5 mr-1" /> Reset
              </Button>
            )}
            <span className="text-sm text-muted-foreground ml-auto">
              {alerts.length} alert{alerts.length !== 1 ? "s" : ""}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5" />
            Alerts
          </CardTitle>
          <CardDescription>{data?.count ?? 0} total alerts</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-64" />
          ) : alerts.length === 0 ? (
            <div className="flex h-32 items-center justify-center text-muted-foreground text-sm">
              No alerts found
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Severity</TableHead>
                  <TableHead>Pattern</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Count</TableHead>
                  <TableHead>Last Seen</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {alerts.map((alert) => {
                  const statusMeta = STATUS_META[alert.status] ?? { label: alert.status, variant: "status_new" as const };
                  return (
                    <TableRow key={alert.id} className={alert.status === "FALSE_POSITIVE" || alert.status === "CLOSED" ? "opacity-60" : ""}>
                      <TableCell>
                        <Badge variant={severityVariant(alert.severity)}>{alert.severity}</Badge>
                      </TableCell>
                      <TableCell className="font-medium max-w-[180px] truncate">{alert.pattern_name}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="gap-1 font-mono text-xs">
                          {alert.data_source?.toUpperCase().includes("S3") ? (
                            <Cloud className="h-3 w-3" />
                          ) : (
                            <Database className="h-3 w-3" />
                          )}
                          {alert.data_source}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs max-w-[180px] truncate" title={alert.location}>
                        {alert.location}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={statusMeta.variant}>
                            {statusMeta.label}
                          </Badge>
                          {alert.thehive_case_id && (
                            <Badge variant="outline" className="text-[10px] px-1 py-0 text-muted-foreground" title={`TheHive case: ${alert.thehive_case_id}`}>
                              TH
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {alert.count}
                        {alert.reopen_count > 0 && (
                          <span className="text-orange-500 ml-1 text-xs">({alert.reopen_count}↺)</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{formatDate(alert.last_seen)}</TableCell>
                      <TableCell>
                        <ActionMenu alert={alert} thehiveEnabled={thehiveEnabled} onUpdate={handleUpdate} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
