"use client";

import { useState } from "react";
import { useSources, useSourcesHealth, useStats } from "@/hooks/use-api";
import { SourcesChart } from "@/components/sources-chart";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
// Tabs removed - using Select dropdown for source type selection
import { Database, CheckCircle, XCircle, Plus, Trash2, Cloud, HardDrive, Info } from "lucide-react";
import { toast } from "sonner";

interface Source {
  type: string;
  name: string;
  config: Record<string, unknown>;
  status?: string;
  message?: string;
}

const SOURCE_TYPES = [
  { value: "mysql", label: "MySQL", icon: Database, fields: [
    { name: "host", label: "Host", type: "text", placeholder: "localhost" },
    { name: "port", label: "Port", type: "number", placeholder: "3306" },
    { name: "database", label: "Database", type: "text", placeholder: "mydb" },
    { name: "user", label: "User", type: "text", placeholder: "root" },
    { name: "password", label: "Password", type: "password", placeholder: "********" },
    { name: "limit_start", label: "Limit Start", type: "number", placeholder: "0" },
    { name: "limit_end", label: "Limit End", type: "number", placeholder: "10000" },
  ]},
  { value: "s3", label: "Amazon S3", icon: Cloud, fields: [
    { name: "access_key", label: "Access Key", type: "text", placeholder: "AKIA..." },
    { name: "secret_key", label: "Secret Key", type: "password", placeholder: "********" },
    { name: "bucket_name", label: "Bucket Name", type: "text", placeholder: "my-bucket" },
    { name: "endpoint_url", label: "Endpoint URL", type: "text", placeholder: "https://s3.amazonaws.com" },
  ]},
  { value: "gdrive", label: "Google Drive", icon: HardDrive, fields: [
    { name: "credentials_file", label: "Credentials File Path", type: "text", placeholder: "/app/credentials/gdrive_credentials.json" },
    { name: "folder_name", label: "Folder Name (empty = all)", type: "text", placeholder: "" },
  ]},
  { value: "onedrive", label: "OneDrive", icon: Cloud, fields: [
    { name: "client_id", label: "Client ID (Azure)", type: "text", placeholder: "your-azure-app-client-id" },
    { name: "client_secret", label: "Client Secret", type: "password", placeholder: "********" },
    { name: "tenant_id", label: "Tenant ID", type: "text", placeholder: "common" },
    { name: "refresh_token", label: "Refresh Token", type: "password", placeholder: "your-refresh-token" },
    { name: "folder_path", label: "Folder Path (empty = root)", type: "text", placeholder: "Documents/sensitive" },
  ]},
];

export default function SourcesPage() {
  const { data: sourcesData, loading: sourcesLoading, refetch } = useSources();
  const { data: healthData, loading: healthLoading } = useSourcesHealth();
  const { data: statsData, loading: statsLoading } = useStats();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [selectedSource, setSelectedSource] = useState<Source | null>(null);
  
  // Form state
  const [sourceType, setSourceType] = useState("mysql");
  const [sourceName, setSourceName] = useState("");
  const [formConfig, setFormConfig] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Combine sources with health status
  const sourcesWithHealth = sourcesData?.sources.map((source) => {
    const health = healthData?.sources.find(
      (h) => h.type === source.type && h.name === source.name
    );
    return { ...source, ...health };
  });

  const resetForm = () => {
    setSourceType("mysql");
    setSourceName("");
    setFormConfig({});
    setSelectedSource(null);
  };

  const handleAdd = async () => {
    if (!sourceName.trim()) {
      toast.error("Source name is required");
      return;
    }

    // Validate required fields
    const currentType = SOURCE_TYPES.find(t => t.value === sourceType);
    const requiredFields = currentType?.fields.filter(f => f.type !== "number") || [];
    for (const field of requiredFields) {
      if (!formConfig[field.name]) {
        toast.error(`Field "${field.label}" is required`);
        return;
      }
    }
    
    setIsSubmitting(true);
    try {
      // Convertir números
      const config = { ...formConfig };
      if (sourceType === "mysql") {
        config.port = formConfig.port || "3306";
        config.limit_start = formConfig.limit_start || "0";
        config.limit_end = formConfig.limit_end || "10000";
      }

      const res = await fetch("/api/config/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: sourceType,
          name: sourceName,
          config,
        }),
      });
      
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error adding source");
      }

      toast.success("Source added successfully");
      setIsAddOpen(false);
      resetForm();
      refetch();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedSource) return;
    
    setIsSubmitting(true);
    try {
      const res = await fetch(
        `/api/config/sources/${selectedSource.type}/${selectedSource.name}`,
        { method: "DELETE" }
      );
      
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error deleting source");
      }

      toast.success("Source deleted successfully");
      setIsDeleteOpen(false);
      resetForm();
      refetch();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const openDelete = (source: Source) => {
    setSelectedSource(source);
    setIsDeleteOpen(true);
  };

  const updateFormConfig = (field: string, value: string) => {
    setFormConfig(prev => ({ ...prev, [field]: value }));
  };

  const currentType = SOURCE_TYPES.find(t => t.value === sourceType);

  const sourceAlertData = statsData?.by_source
    ? Object.entries(statsData.by_source).map(([name, count]) => ({ name, count }))
    : [];

  return (
    <div className="space-y-6">
      {/* Alerts by Source - Card grid */}
      {(statsLoading || sourceAlertData.length > 0) && (
        <SourcesChart data={sourceAlertData} loading={statsLoading} />
      )}

      <div className="flex items-center justify-between">
        <Button onClick={() => { resetForm(); setIsAddOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" />
          New Source
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5" />
            <CardTitle>Configured Sources</CardTitle>
          </div>
          <CardDescription>
            {sourcesLoading ? "Loading..." : `${sourcesData?.total || 0} sources monitored`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sourcesLoading || healthLoading ? (
            <Skeleton className="h-64" />
          ) : sourcesWithHealth && sourcesWithHealth.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Host/Endpoint</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sourcesWithHealth.map((source) => (
                  <TableRow key={`${source.type}-${source.name}`}>
                    <TableCell className="font-medium uppercase">
                      {source.type}
                    </TableCell>
                    <TableCell>{source.name}</TableCell>
                    <TableCell>
                      {(source.config.host as string) ||
                        (source.config.endpoint_url as string) ||
                        (source.config.credentials_file as string) ||
                        (source.config.folder_path as string) ||
                        "N/A"}
                    </TableCell>
                    <TableCell>
                      {source.status === "connected" ? (
                        <Badge
                          variant="outline"
                          className="text-green-600 border-green-600"
                        >
                          <CheckCircle className="mr-1 h-3 w-3" />
                          Connected
                        </Badge>
                      ) : source.status === "configured" ? (
                        <Badge
                          variant="outline"
                          className="text-blue-600 border-blue-600"
                        >
                          <Info className="mr-1 h-3 w-3" />
                          Configured
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-red-600 border-red-600"
                        >
                          <XCircle className="mr-1 h-3 w-3" />
                          Error
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-red-600 hover:text-red-700"
                        onClick={() => openDelete(source)}
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex h-32 items-center justify-center text-muted-foreground">
              No sources configured
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialog: Add Source */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-[550px] max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Add New Source</DialogTitle>
            <DialogDescription>
              Configure a new data source
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 pr-1">
            <div className="space-y-2">
              <Label>Source Type</Label>
              <Select value={sourceType} onValueChange={(v) => { setSourceType(v); setFormConfig({}); }}>
                <SelectTrigger>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {SOURCE_TYPES.map((type) => (
                    <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="source-name">Source Name</Label>
              <Input
                id="source-name"
                placeholder={`e.g. ${sourceType}_production`}
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Unique identifier for this source
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {currentType?.fields.map((field) => (
                <div key={field.name} className="space-y-2">
                  <Label htmlFor={field.name}>{field.label}</Label>
                  <Input
                    id={field.name}
                    type={field.type}
                    placeholder={field.placeholder}
                    value={formConfig[field.name] || ""}
                    onChange={(e) => updateFormConfig(field.name, e.target.value)}
                  />
                </div>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAdd} disabled={isSubmitting}>
              {isSubmitting ? "Adding..." : "Add Source"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Delete Source */}
      <Dialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Delete Source</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete source &quot;{selectedSource?.name}&quot; ({selectedSource?.type})?
              This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={isSubmitting}>
              {isSubmitting ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
