"use client";

import { useState, useEffect } from "react";
import { useTheHiveCases, useTheHiveStatus, useFeatures, useNotifications } from "@/hooks/use-api";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Briefcase, CheckCircle, XCircle, RefreshCw, Filter, Database, Cloud, Loader2, AlertCircle, MoreHorizontal, CheckCircle2, EyeOff, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { syncTheHive } from "@/hooks/use-api";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const SEVERITY_LABELS: Record<number, string> = {
  1: "LOW",
  2: "MEDIUM",
  3: "HIGH",
  4: "CRITICAL",
};

const SEVERITIES = [
  { value: "ALL",      label: "All severities" },
  { value: "CRITICAL", label: "Critical" },
  { value: "HIGH",     label: "High" },
  { value: "MEDIUM",   label: "Medium" },
  { value: "LOW",      label: "Low" },
];

const STATUSES = [
  { value: "ALL",           label: "All statuses" },
  { value: "New",           label: "New" },
  { value: "InProgress",    label: "In Progress" },
  { value: "FalsePositive", label: "False Positive" },
  { value: "TruePositive",  label: "True Positive" },
];

const STATUS_META: Record<string, { label: string; variant: "status_new" | "status_inprogress" | "status_false_positive" | "status_resolved" | "status_open" }> = {
  New:           { label: "NEW",            variant: "status_new" },
  InProgress:    { label: "IN PROGRESS",    variant: "status_inprogress" },
  FalsePositive: { label: "FALSE POSITIVE", variant: "status_false_positive" },
  TruePositive:  { label: "TRUE POSITIVE",  variant: "status_resolved" },
  Open:          { label: "OPEN",           variant: "status_open" },
};

function severityVariant(severity: number) {
  switch (severity) {
    case 4: return "critical" as const;
    case 3: return "high" as const;
    case 2: return "medium" as const;
    default: return "low" as const;
  }
}

// Extract source and clean name from title "[MYSQL] Credit Card - Visa"
function parseTitle(title: string): { source: string; name: string } {
  const match = title.match(/^\[([^\]]+)\]\s*(.+)$/);
  if (match) {
    return { source: match[1], name: match[2] };
  }
  return { source: "", name: title };
}

function formatDate(ts: number | string | undefined): string {
  if (!ts) return "N/A";
  const date = typeof ts === "string" ? new Date(ts) : new Date(ts);
  return date.toLocaleDateString("en-US", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

// ─── Case Action Menu ─────────────────────────────────────────────────────────

interface CaseActionMenuProps {
  caseId: string;
  currentStatus: string;
  onUpdate: (caseId: string, newStatus: string) => void;
}

function CaseActionMenu({ caseId, currentStatus, onUpdate }: CaseActionMenuProps) {
  const [busy, setBusy] = useState(false);

  async function act(thStatus: string, resolution?: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/thehive/cases/${caseId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: thStatus, resolution }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      onUpdate(caseId, thStatus);
      const label = STATUS_META[thStatus]?.label ?? thStatus;
      toast.success(`Case set to ${label}`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  const isFinal = currentStatus === "FalsePositive" || currentStatus === "TruePositive";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-7 w-7" disabled={busy}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="text-xs">Update case</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="gap-2 text-green-600"
          disabled={currentStatus === "InProgress"}
          onClick={() => act("InProgress")}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Accept (In Progress)
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-2 text-purple-600"
          disabled={currentStatus === "FalsePositive"}
          onClick={() => act("FalsePositive")}
        >
          <XCircle className="h-3.5 w-3.5" />
          False Positive
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-2 text-muted-foreground"
          disabled={currentStatus === "TruePositive"}
          onClick={() => act("TruePositive")}
        >
          <EyeOff className="h-3.5 w-3.5" />
          Close (True Positive)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function CasesPage() {
  const { data: features, loading: featuresLoading, refetch: refetchFeatures } = useFeatures();
  const { data: notificationsData, loading: notificationsLoading, refetch: refetchNotifications } = useNotifications();

  const thehiveChannel = notificationsData?.channels?.thehive;
  const isTheHiveEnabled = thehiveChannel?.enabled ?? false;

  const shouldFetchTheHive = !!features?.thehive_enabled && isTheHiveEnabled;
  const { data: casesData, loading: casesLoading, refetch } = useTheHiveCases(shouldFetchTheHive);
  const { data: statusData, loading: statusLoading } = useTheHiveStatus(shouldFetchTheHive);

  const [syncing, setSyncing] = useState(false);
  const [severity, setSeverity] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [source, setSource] = useState("ALL");
  const [localStatuses, setLocalStatuses] = useState<Record<string, string>>({});

  const handleCaseUpdate = (caseId: string, newStatus: string) => {
    setLocalStatuses((prev) => ({ ...prev, [caseId]: newStatus }));
  };

  // Poll while TheHive is disabled to detect when it gets enabled
  useEffect(() => {
    if (!shouldFetchTheHive) {
      const interval = setInterval(() => {
        refetchFeatures();
        refetchNotifications();
      }, 3000);
      return () => clearInterval(interval);
    }
  }, [shouldFetchTheHive, refetchFeatures, refetchNotifications]);

  // TheHive not configured at system level
  if (!featuresLoading && !features?.thehive_enabled) {
    return (
      <div className="space-y-6">
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Briefcase className="h-12 w-12 text-muted-foreground mb-4" />
            <CardTitle className="mb-2">TheHive not configured</CardTitle>
            <CardDescription className="text-center max-w-md mb-4">
              Configure the connection with TheHive to manage security cases.
            </CardDescription>
            <Button variant="outline" onClick={() => window.location.href = '/settings'}>
              Configure connection
            </Button>
            <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              Checking status...
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // TheHive disabled in notification settings
  if (!featuresLoading && !notificationsLoading && features?.thehive_enabled && !isTheHiveEnabled) {
    return (
      <div className="space-y-6">
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Briefcase className="h-12 w-12 text-muted-foreground mb-4" />
            <CardTitle className="mb-2">TheHive disabled</CardTitle>
            <CardDescription className="text-center max-w-md mb-4">
              The TheHive integration is disabled in notification settings.
              Cases will not sync until you enable it.
            </CardDescription>
            <Button variant="outline" onClick={() => window.location.href = '/settings'}>
              Go to Settings
            </Button>
            <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              Checking status...
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleSync = async () => {
    setSyncing(true);
    try {
      const result = await syncTheHive();
      toast.success(result.message);
      refetch();
    } catch {
      toast.error("Error syncing with TheHive");
    } finally {
      setSyncing(false);
    }
  };

  // Derive unique sources from case titles
  const allSources = Array.from(new Set(
    (casesData?.cases ?? []).map((c) => parseTitle(c.title).source.toUpperCase()).filter(Boolean)
  ));

  const filteredCases = casesData?.cases?.filter((caseItem) => {
    const matchSeverity = severity === "ALL" || SEVERITY_LABELS[caseItem.severity] === severity;
    const currentStatus = localStatuses[caseItem._id] ?? caseItem.status;
    const matchStatus = status === "ALL" || currentStatus === status;
    const caseSource = parseTitle(caseItem.title).source.toUpperCase();
    const matchSource = source === "ALL" || caseSource === source;
    return matchSeverity && matchStatus && matchSource;
  }) || [];

  const isConnected = statusData?.status === "connected";

  const renderStatusBadge = () => {
    if (statusLoading) return <Skeleton className="h-5 w-24" />;
    switch (statusData?.status) {
      case "connected":
        return (
          <Badge variant="outline" className="text-green-600 border-green-600">
            <CheckCircle className="mr-1 h-3 w-3" />
            Connected
          </Badge>
        );
      case "missing_credentials":
        return (
          <Badge variant="outline" className="text-amber-600 border-amber-600" title={statusData?.message}>
            <AlertCircle className="mr-1 h-3 w-3" />
            No API Key
          </Badge>
        );
      case "unauthorized":
        return (
          <Badge variant="outline" className="text-orange-600 border-orange-600" title={statusData?.message}>
            <XCircle className="mr-1 h-3 w-3" />
            Invalid API Key
          </Badge>
        );
      case "unreachable":
        return (
          <Badge variant="outline" className="text-red-600 border-red-600" title={statusData?.message}>
            <XCircle className="mr-1 h-3 w-3" />
            Unreachable
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-red-600 border-red-600" title={statusData?.message}>
            <XCircle className="mr-1 h-3 w-3" />
            Disconnected
          </Badge>
        );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Cases</h1>
          <p className="text-muted-foreground text-sm">Security cases managed in TheHive</p>
        </div>
        <Button onClick={handleSync} disabled={syncing || !isConnected} size="sm">
          <RefreshCw className={`mr-2 h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          Sync Alerts
        </Button>
      </div>

      {/* Connection Status */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">TheHive Status:</span>
            {renderStatusBadge()}
          </div>
        </CardContent>
      </Card>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">Filter by:</span>
            </div>
            <Select value={severity} onValueChange={setSeverity}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Severity" />
              </SelectTrigger>
              <SelectContent>
                {SEVERITIES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {allSources.length > 0 && (
              <Select value={source} onValueChange={setSource}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Source" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All sources</SelectItem>
                  {allSources.map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {(severity !== "ALL" || status !== "ALL" || source !== "ALL") && (
              <Button variant="ghost" size="sm" onClick={() => { setSeverity("ALL"); setStatus("ALL"); setSource("ALL"); }} className="text-muted-foreground">
                <RotateCcw className="h-3.5 w-3.5 mr-1" /> Reset
              </Button>
            )}
            <span className="text-sm text-muted-foreground ml-auto">
              {filteredCases.length} case{filteredCases.length !== 1 ? "s" : ""}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Cases Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Briefcase className="h-5 w-5" />
            Cases
          </CardTitle>
          <CardDescription>{casesData?.cases?.length || 0} total cases</CardDescription>
        </CardHeader>
        <CardContent>
          {casesLoading ? (
            <Skeleton className="h-64" />
          ) : filteredCases.length === 0 ? (
            <div className="flex h-32 items-center justify-center text-muted-foreground text-sm">
              No cases found
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Severity</TableHead>
                  <TableHead>Finding</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCases.map((caseItem) => {
                  const { source, name } = parseTitle(caseItem.title);
                  const currentStatus = localStatuses[caseItem._id] ?? caseItem.status;
                  const statusMeta = STATUS_META[currentStatus] ?? { label: currentStatus, variant: "status_open" as const };
                  const isFinal = currentStatus === "FalsePositive" || currentStatus === "TruePositive";
                  return (
                    <TableRow key={caseItem._id} className={isFinal ? "opacity-60" : ""}>
                      <TableCell>
                        <Badge variant={severityVariant(caseItem.severity)}>
                          {SEVERITY_LABELS[caseItem.severity] || "UNKNOWN"}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-medium max-w-[180px] truncate" title={name}>
                        {name}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="gap-1 font-mono text-xs">
                          {source.toUpperCase().includes("S3") ? (
                            <Cloud className="h-3 w-3" />
                          ) : (
                            <Database className="h-3 w-3" />
                          )}
                          {source.toUpperCase()}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusMeta.variant}>
                          {statusMeta.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(caseItem.createdAt)}
                      </TableCell>
                      <TableCell>
                        <CaseActionMenu
                          caseId={caseItem._id}
                          currentStatus={currentStatus}
                          onUpdate={handleCaseUpdate}
                        />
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
