"use client";

import { motion } from "framer-motion";
import {
  Briefcase,
  CheckCircle,
  XCircle,
  RefreshCw,
  ExternalLink,
  AlertCircle,
} from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useTheHiveCases,
  useTheHiveStatus,
  useFeatures,
  syncTheHive,
} from "@/hooks/use-api";
import { toast } from "sonner";
import { useState } from "react";

export default function CasesPage() {
  const { data: features, loading: featuresLoading } = useFeatures();
  const isEnabled = features?.thehive_enabled ?? false;
  const { data: casesData, loading: casesLoading, refetch } = useTheHiveCases(isEnabled);
  const { data: statusData, loading: statusLoading } = useTheHiveStatus(isEnabled);
  const [syncing, setSyncing] = useState(false);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const result = await syncTheHive();
      toast.success(result.message);
      refetch();
    } catch {
      toast.error("Failed to sync with TheHive");
    } finally {
      setSyncing(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      New: "text-blue-400 border-blue-500/30",
      InProgress: "text-cyber-cyan border-cyber-cyan/30",
      Resolved: "text-green-400 border-green-500/30",
      Closed: "text-muted-foreground border-cyber-border",
    };
    return (
      <Badge variant="outline" className={styles[status] || ""}>
        {status}
      </Badge>
    );
  };

  const getConnectionStatus = () => {
    if (statusLoading) return <Skeleton className="h-5 w-24" />;
    switch (statusData?.status) {
      case "connected":
        return (
          <Badge
            variant="outline"
            className="text-green-400 border-green-500/30"
          >
            <CheckCircle className="h-3 w-3 mr-1" />
            Connected
          </Badge>
        );
      case "missing_credentials":
        return (
          <Badge
            variant="outline"
            className="text-amber-400 border-amber-500/30"
          >
            <AlertCircle className="h-3 w-3 mr-1" />
            No API Key
          </Badge>
        );
      case "unauthorized":
        return (
          <Badge variant="outline" className="text-red-400 border-red-500/30">
            <XCircle className="h-3 w-3 mr-1" />
            Unauthorized
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-red-400 border-red-500/30">
            <XCircle className="h-3 w-3 mr-1" />
            Disconnected
          </Badge>
        );
    }
  };

  if (featuresLoading) {
    return (
      <>
        <Sidebar />
        <main className="flex-1 overflow-y-auto bg-cyber-grid p-6">
          <Skeleton className="h-8 w-48 mb-4" />
          <Skeleton variant="card" className="h-96" />
        </main>
      </>
    );
  }

  if (!isEnabled) {
    return (
      <>
        <Sidebar />
        <main className="flex-1 overflow-y-auto bg-cyber-grid">
          <div className="p-6 max-w-[1600px] mx-auto">
            <Card>
              <CardContent className="p-12 text-center">
                <Briefcase className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-30" />
                <h2 className="text-xl font-bold mb-2">TheHive Not Configured</h2>
                <p className="text-muted-foreground mb-6 max-w-md mx-auto">
                  Configure TheHive integration to manage security cases and
                  synchronize alerts.
                </p>
                <Button variant="secondary">Go to Settings</Button>
              </CardContent>
            </Card>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <Sidebar />
      <main className="flex-1 overflow-y-auto bg-cyber-grid">
        <div className="p-6 space-y-6 max-w-[1600px] mx-auto">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center justify-between"
          >
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Cases</h1>
              <p className="text-muted-foreground text-sm mt-1">
                TheHive case management
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>Status:</span>
                {getConnectionStatus()}
              </div>
              <Button
                variant="secondary"
                leftIcon={<RefreshCw className="h-4 w-4" />}
                onClick={refetch}
              >
                Refresh
              </Button>
              <Button
                leftIcon={
                  syncing ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <Briefcase className="h-4 w-4" />
                  )
                }
                onClick={handleSync}
                disabled={syncing || statusData?.status !== "connected"}
              >
                Sync Alerts
              </Button>
            </div>
          </motion.div>

          {/* Cases Table */}
          <Card>
            <CardHeader icon={<Briefcase className="h-4 w-4 text-cyber-cyan" />}>
              <CardTitle>Active Cases</CardTitle>
            </CardHeader>
            <CardContent>
              {casesLoading ? (
                <Skeleton variant="card" className="h-64" />
              ) : casesData?.cases?.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-cyber-border">
                        <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">
                          Title
                        </th>
                        <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">
                          Severity
                        </th>
                        <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">
                          Status
                        </th>
                        <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">
                          Created
                        </th>
                        <th className="w-10"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {casesData.cases.map((caseItem: any, index: number) => (
                        <motion.tr
                          key={caseItem._id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: index * 0.05 }}
                          className="border-b border-cyber-border/50 hover:bg-cyber-dark/50"
                        >
                          <td className="py-3 px-4">
                            <div className="font-medium max-w-md truncate">
                              {caseItem.title}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <Badge
                              variant="ghost"
                              severity={
                                caseItem.severity === 4
                                  ? "critical"
                                  : caseItem.severity === 3
                                  ? "high"
                                  : caseItem.severity === 2
                                  ? "medium"
                                  : "low"
                              }
                              className="text-[10px]"
                            >
                              {caseItem.severity === 4
                                ? "CRITICAL"
                                : caseItem.severity === 3
                                ? "HIGH"
                                : caseItem.severity === 2
                                ? "MEDIUM"
                                : "LOW"}
                            </Badge>
                          </td>
                          <td className="py-3 px-4">
                            {getStatusBadge(caseItem.status)}
                          </td>
                          <td className="py-3 px-4 text-sm text-muted-foreground">
                            {caseItem.createdAt
                              ? new Date(caseItem.createdAt).toLocaleDateString()
                              : "N/A"}
                          </td>
                          <td className="py-3 px-4">
                            <button className="p-1.5 hover:bg-cyber-dark rounded transition-colors">
                              <ExternalLink className="h-4 w-4" />
                            </button>
                          </td>
                        </motion.tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-12">
                  <Briefcase className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-30" />
                  <p className="text-muted-foreground">No cases found</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Sync alerts to create cases in TheHive
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </>
  );
}
