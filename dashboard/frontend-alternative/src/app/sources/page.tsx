"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Database,
  Cloud,
  HardDrive,
  CheckCircle,
  XCircle,
  Plus,
  Trash2,
  RefreshCw,
} from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useSources, useSourcesHealth } from "@/hooks/use-api";
import { toast } from "sonner";
import type { Source } from "@/types";

const SOURCE_ICONS: Record<string, React.ElementType> = {
  mysql: Database,
  s3: Cloud,
  gdrive: HardDrive,
  onedrive: Cloud,
};

export default function SourcesPage() {
  const { data: sourcesData, loading, refetch } = useSources();
  const { data: healthData } = useSourcesHealth();
  const [showAddModal, setShowAddModal] = useState(false);

  const sourcesWithHealth =
    sourcesData?.sources.map((source) => {
      const health = healthData?.sources.find(
        (h) => h.type === source.type && h.name === source.name
      );
      return { ...source, ...health };
    }) || [];

  const handleDelete = async (source: Source) => {
    try {
      const res = await fetch(
        `/api/config/sources/${source.type}/${source.name}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to delete");
      refetch();
      toast.success("Source deleted");
    } catch {
      toast.error("Failed to delete source");
    }
  };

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
              <h1 className="text-2xl font-bold tracking-tight">Data Sources</h1>
              <p className="text-muted-foreground text-sm mt-1">
                Configure and monitor your data sources
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="secondary"
                leftIcon={<RefreshCw className="h-4 w-4" />}
                onClick={refetch}
              >
                Refresh
              </Button>
              <Button
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={() => setShowAddModal(true)}
              >
                Add Source
              </Button>
            </div>
          </motion.div>

          {/* Sources Grid */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} variant="card" className="h-40" />
              ))}
            </div>
          ) : sourcesWithHealth.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {sourcesWithHealth.map((source, index) => {
                const Icon = SOURCE_ICONS[source.type] || Database;
                const isConnected = source.status === "connected";

                return (
                  <motion.div
                    key={`${source.type}-${source.name}`}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.05 }}
                  >
                    <Card hover>
                      <CardContent className="p-5">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            <div
                              className={`
                                p-3 rounded-lg
                                ${
                                  isConnected
                                    ? "bg-green-500/10 text-green-400"
                                    : "bg-amber-500/10 text-amber-400"
                                }
                              `}
                            >
                              <Icon className="h-6 w-6" />
                            </div>
                            <div>
                              <h3 className="font-semibold">{source.name}</h3>
                              <Badge variant="ghost" className="text-[10px] uppercase">
                                {source.type}
                              </Badge>
                            </div>
                          </div>
                          <button
                            onClick={() => handleDelete(source)}
                            className="p-2 hover:bg-red-500/10 hover:text-red-400 rounded-lg transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="mt-4 space-y-2">
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">Status</span>
                            <div className="flex items-center gap-1.5">
                              {isConnected ? (
                                <>
                                  <CheckCircle className="h-3.5 w-3.5 text-green-400" />
                                  <span className="text-green-400">Connected</span>
                                </>
                              ) : (
                                <>
                                  <XCircle className="h-3.5 w-3.5 text-amber-400" />
                                  <span className="text-amber-400">
                                    {source.status || "Unknown"}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {source.message && (
                            <div className="text-xs text-muted-foreground truncate">
                              {source.message}
                            </div>
                          )}

                          <div className="pt-3 mt-3 border-t border-cyber-border">
                            <code className="text-xs text-muted-foreground font-mono">
                              {source.config.host ||
                                source.config.endpoint_url ||
                                source.config.bucket_name ||
                                "configured"}
                            </code>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <Card>
              <CardContent className="p-12 text-center">
                <Database className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-30" />
                <h3 className="text-lg font-semibold mb-2">No sources configured</h3>
                <p className="text-muted-foreground mb-6">
                  Add your first data source to start monitoring
                </p>
                <Button onClick={() => setShowAddModal(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Source
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </main>

      {/* Add Source Modal - Simplified */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md bg-cyber-panel border border-cyber-border rounded-xl p-6"
          >
            <h2 className="text-xl font-bold mb-2">Add Source</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Source configuration is managed through the main dashboard.
            </p>
            <div className="flex justify-end">
              <Button onClick={() => setShowAddModal(false)}>Close</Button>
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
}
