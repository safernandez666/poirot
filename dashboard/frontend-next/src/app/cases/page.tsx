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
import { Briefcase, CheckCircle, XCircle, RefreshCw, Filter, Database, Cloud, Loader2, AlertCircle, MoreHorizontal, CheckCircle2, EyeOff } from "lucide-react";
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

// Extraer fuente y nombre limpio del título "[MYSQL] Credit Card - Visa"
function parseTitle(title: string): { source: string; name: string } {
  const match = title.match(/^\[([^\]]+)\]\s*(.+)$/);
  if (match) {
    return { source: match[1], name: match[2] };
  }
  return { source: "", name: title };
}

function formatDate(ts: number | string | undefined): string {
  if (!ts) return "N/A";
  // TheHive puede enviar timestamps en milisegundos o ISO strings
  const date = typeof ts === "string" ? new Date(ts) : new Date(ts);
  return date.toLocaleDateString("en-US", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

const SEVERITY_FILTERS = ["ALL", "CRITICAL", "HIGH", "MEDIUM", "LOW"];
const STATUS_FILTERS = ["ALL", "Open", "InProgress", "Resolved", "Closed"];

// ─── Case Action Menu ─────────────────────────────────────────────────────────

interface CaseActionMenuProps {
  caseId: string;
  currentStatus: string;
  onUpdate: (caseId: string, newThStatus: string, newLocalStatus: string) => void;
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
      const localStatus: string = data.local_status ?? thStatus;
      onUpdate(caseId, thStatus, localStatus);
      toast.success(`Case set to ${thStatus} · alert updated to ${localStatus}`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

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
          onClick={() => act("Resolved", "FalsePositive")}
        >
          <XCircle className="h-3.5 w-3.5" />
          False Positive
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-2 text-muted-foreground"
          disabled={currentStatus === "Resolved"}
          onClick={() => act("Resolved", "TruePositive")}
        >
          <EyeOff className="h-3.5 w-3.5" />
          Close (Resolved)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function CasesPage() {
  const { data: features, loading: featuresLoading, refetch: refetchFeatures } = useFeatures();
  const { data: notificationsData, loading: notificationsLoading, refetch: refetchNotifications } = useNotifications();
  
  // Verificar si The Hive está habilitado en notificaciones
  const thehiveChannel = notificationsData?.channels?.thehive;
  const isTheHiveEnabled = thehiveChannel?.enabled ?? false;
  
  // Solo llamar a los hooks de TheHive si está habilitado a nivel sistema y notificaciones
  const shouldFetchTheHive = !!features?.thehive_enabled && isTheHiveEnabled;
  const { data: casesData, loading: casesLoading, refetch } = useTheHiveCases(shouldFetchTheHive);
  const { data: statusData, loading: statusLoading } = useTheHiveStatus(shouldFetchTheHive);
  
  const [syncing, setSyncing] = useState(false);
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [localStatuses, setLocalStatuses] = useState<Record<string, string>>({});

  const handleCaseUpdate = (caseId: string, newThStatus: string) => {
    setLocalStatuses((prev) => ({ ...prev, [caseId]: newThStatus }));
  };
  
  // Polling: verificar periódicamente si TheHive se habilitó desde otra pestaña/settings
  useEffect(() => {
    // Solo hacer polling cuando TheHive está deshabilitado para detectar cuando se habilite
    if (!shouldFetchTheHive) {
      const interval = setInterval(() => {
        refetchFeatures();
        refetchNotifications();
      }, 3000); // Cada 3 segundos
      return () => clearInterval(interval);
    }
  }, [shouldFetchTheHive, refetchFeatures, refetchNotifications]);

  // Nivel sistema: TheHive no está configurado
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
  
  // Nivel notificaciones: TheHive está deshabilitado en configuración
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
            <div className="flex items-center gap-4">
              <Button variant="outline" onClick={() => window.location.href = '/settings'}>
                Go to Settings
              </Button>
            </div>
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
    } catch (error) {
      toast.error("Error syncing with TheHive");
    } finally {
      setSyncing(false);
    }
  };

  // Filtrar casos
  const filteredCases = casesData?.cases?.filter((caseItem) => {
    const matchSeverity = severityFilter === "ALL" || SEVERITY_LABELS[caseItem.severity] === severityFilter;
    const matchStatus = statusFilter === "ALL" || caseItem.status === statusFilter;
    return matchSeverity && matchStatus;
  }) || [];

  const isConnected = statusData?.status === "connected";
  
  // Helper para renderizar el estado de conexion
  const renderStatusBadge = () => {
    if (statusLoading) {
      return <Skeleton className="h-5 w-24" />;
    }
    
    const status = statusData?.status;
    
    switch (status) {
      case 'connected':
        return (
          <Badge variant="outline" className="text-green-600 border-green-600">
            <CheckCircle className="mr-1 h-3 w-3" />
            Connected
          </Badge>
        );
      case 'missing_credentials':
        return (
          <Badge variant="outline" className="text-amber-600 border-amber-600" title={statusData?.message}>
            <AlertCircle className="mr-1 h-3 w-3" />
            Sin API Key
          </Badge>
        );
      case 'unauthorized':
        return (
          <Badge variant="outline" className="text-orange-600 border-orange-600" title={statusData?.message}>
            <XCircle className="mr-1 h-3 w-3" />
            API Key Invalida
          </Badge>
        );
      case 'unreachable':
        return (
          <Badge variant="outline" className="text-red-600 border-red-600" title={statusData?.message}>
            <XCircle className="mr-1 h-3 w-3" />
            No Responde
          </Badge>
        );
      case 'error':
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
      <div className="flex items-center justify-end">
        <Button onClick={handleSync} disabled={syncing || !isConnected}>
          <RefreshCw className={`mr-2 h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          Sync Alerts
        </Button>
      </div>

      {/* Connection Status */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">TheHive Status:</span>
              {renderStatusBadge()}
            </div>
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
            <Select value={severityFilter} onValueChange={setSeverityFilter}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Severity" />
              </SelectTrigger>
              <SelectContent>
                {SEVERITY_FILTERS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s === "ALL" ? "All severities" : s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_FILTERS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s === "ALL" ? "All statuses" : s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-sm text-muted-foreground ml-auto">
              Showing {filteredCases.length} of {casesData?.cases?.length || 0} cases
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Cases Table */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Briefcase className="h-5 w-5" />
            <CardTitle>Cases in TheHive</CardTitle>
          </div>
          <CardDescription>
            {casesData?.cases?.length || 0} total cases
          </CardDescription>
        </CardHeader>
        <CardContent>
          {casesLoading ? (
            <Skeleton className="h-64" />
          ) : filteredCases.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Source</TableHead>
                  <TableHead>Finding</TableHead>
                  <TableHead>Severity</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCases.map((caseItem) => {
                  const { source, name } = parseTitle(caseItem.title);
                  const currentStatus = localStatuses[caseItem._id] ?? caseItem.status;
                  const isResolved = currentStatus === "Resolved" || currentStatus === "Closed"
                    || currentStatus === "FalsePositive" || currentStatus === "TruePositive";
                  return (
                    <TableRow key={caseItem._id} className={isResolved ? "opacity-60" : ""}>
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
                      <TableCell className="font-medium max-w-[300px] truncate" title={caseItem.title}>
                        {name}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            caseItem.severity === 4 ? "critical"
                            : caseItem.severity === 3 ? "high"
                            : caseItem.severity === 2 ? "medium"
                            : "low"
                          }
                        >
                          {SEVERITY_LABELS[caseItem.severity] || "UNKNOWN"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            currentStatus === "InProgress" ? "status_inprogress"
                            : currentStatus === "FalsePositive" ? "status_false_positive"
                            : currentStatus === "TruePositive" || currentStatus === "Resolved" || currentStatus === "Closed" ? "status_resolved"
                            : "status_open"
                          }
                        >
                          {currentStatus}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">{formatDate(caseItem.createdAt)}</TableCell>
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
          ) : (
            <div className="flex h-32 items-center justify-center text-muted-foreground">
              No cases match the current filters
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
