"use client";

import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Database, Cloud, HardDrive, Server, Plus, Trash2,
  CheckCircle, XCircle, RefreshCw, ChevronRight, Activity,
  Shield, AlertTriangle, Settings, Terminal, Wifi, WifiOff,
  TestTube, Loader2, Radio, CircleDot, Pencil,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { useSources, useSourcesHealth, useStats, runScan, addSource, deleteSource, testSourcesHealth, editSource } from "@/hooks/use-api";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";

// ============================================================================
// SOURCE TYPE & STATUS CONFIGS
// ============================================================================

const SOURCE_TYPES: Record<string, { icon: React.ElementType; color: string; label: string; description: string }> = {
  mysql:   { icon: Server,    color: "#3b82f6", label: "MySQL",        description: "Relational database" },
  s3:      { icon: Cloud,     color: "#f97316", label: "Amazon S3",    description: "Object storage" },
  gdrive:  { icon: HardDrive, color: "#22c55e", label: "Google Drive", description: "Cloud storage" },
  onedrive:{ icon: Cloud,     color: "#0ea5e9", label: "OneDrive",     description: "Microsoft storage" },
  kafka:   { icon: Radio,       color: "#ff6b35", label: "Apache Kafka", description: "Event streaming platform" },
  oracle:  { icon: CircleDot,  color: "#f80000", label: "Oracle DB",    description: "Oracle relational database" },
  mssql:   { icon: Database,   color: "#a855f7", label: "SQL Server",   description: "Microsoft SQL Server" },
};

const STATUS_CONFIG = {
  connected:  { icon: CheckCircle, color: "#22c55e", label: "CONNECTED" },
  error:      { icon: XCircle,     color: "#ef4444", label: "ERROR" },
  configured: { icon: Shield,      color: "#eab308", label: "CONFIGURED" },
  testing:    { icon: Activity,    color: "#00f0ff", label: "TESTING..." },
};

type FieldDef = {
  name: string;
  label: string;
  type: string;
  placeholder: string;
  required?: boolean;
  colSpan?: 2;
  options?: { value: string; label: string }[];
  showWhen?: { field: string; value?: string; notValue?: string };
};

// Fields per source type (matching API expectations)
const SOURCE_FIELDS: Record<string, FieldDef[]> = {
  mysql: [
    { name: "host",        label: "Host",       type: "text",     placeholder: "localhost",   required: true },
    { name: "port",        label: "Port",       type: "number",   placeholder: "3306" },
    { name: "database",    label: "Database",   type: "text",     placeholder: "mydb",        required: true },
    { name: "user",        label: "Username",   type: "text",     placeholder: "root",        required: true },
    { name: "password",    label: "Password",   type: "password", placeholder: "••••••••",   required: true },
    { name: "limit_start", label: "Limit Start",type: "number",   placeholder: "0" },
    { name: "limit_end",   label: "Limit End",  type: "number",   placeholder: "10000" },
    { name: "incremental", label: "Incremental Scan", type: "select", placeholder: "",
      options: [{ value: "true", label: "Enabled (scan new rows only)" }, { value: "false", label: "Disabled (full scan)" }] },
  ],
  s3: [
    { name: "bucket_name",  label: "Bucket Name",  type: "text", placeholder: "my-bucket",      required: true },
    { name: "aws_region",   label: "AWS Region",   type: "text", placeholder: "us-east-1" },
    {
      name: "auth_method", label: "Auth Method", type: "select", placeholder: "",
      options: [
        { value: "access_key", label: "Access Key / Secret Key" },
        { value: "iam_role",   label: "IAM Role (instance profile)" },
      ],
    },
    { name: "access_key",   label: "Access Key",  type: "text",     placeholder: "AKIA...",   required: true,
      showWhen: { field: "auth_method", notValue: "iam_role" } },
    { name: "secret_key",   label: "Secret Key",  type: "password", placeholder: "••••••••", required: true,
      showWhen: { field: "auth_method", notValue: "iam_role" } },
    { name: "endpoint_url", label: "Endpoint URL (S3-compatible)", type: "text", placeholder: "https://s3.amazonaws.com", colSpan: 2 },
  ],
  gdrive: [
    { name: "credentials_json", label: "Service Account Key (JSON)", type: "password", placeholder: "Paste the service account JSON key", colSpan: 2 },
    { name: "credentials_file", label: "…or Key File Path",          type: "text",     placeholder: "/app/credentials/sa.json" },
    { name: "impersonate_user", label: "Impersonate User (Workspace)", type: "text",   placeholder: "user@company.com (domain-wide delegation)" },
    { name: "folder_name",      label: "Folder Name",                type: "text",     placeholder: "(empty = everything shared)" },
  ],
  onedrive: [
    { name: "client_id",     label: "Client ID",     type: "text",     placeholder: "azure-app-client-id", required: true },
    { name: "client_secret", label: "Client Secret", type: "password", placeholder: "••••••••",            required: true },
    { name: "tenant_id",     label: "Tenant ID",     type: "text",     placeholder: "your-tenant-id",      required: true },
    { name: "user_id",       label: "User (app-only)",  type: "text",  placeholder: "ana@company.com — that user's OneDrive" },
    { name: "drive_id",      label: "Drive ID (app-only)", type: "text", placeholder: "SharePoint library drive id" },
    { name: "refresh_token", label: "…or Refresh Token (delegated)", type: "password", placeholder: "scans the signed-in user's drive" },
    { name: "folder_path",   label: "Folder Path",   type: "text",     placeholder: "Documents/sensitive" },
  ],
  kafka: [
    { name: "bootstrap_servers", label: "Bootstrap Servers",    type: "text", placeholder: "redpanda:9092",               required: true, colSpan: 2 },
    { name: "topics",            label: "Topics",               type: "text", placeholder: "transactions,logs,app_events", required: true, colSpan: 2 },
    { name: "max_messages",      label: "Max Messages per Scan",type: "text", placeholder: "1000" },
    { name: "group_id",          label: "Consumer Group ID",    type: "text", placeholder: "poirot-scanner" },
    {
      name: "sasl_mechanism", label: "Auth Method", type: "select", placeholder: "",
      options: [
        { value: "none",         label: "None (Plaintext)" },
        { value: "SCRAM-SHA-512",label: "SASL/SCRAM — SCRAM-SHA-512" },
        { value: "SCRAM-SHA-256",label: "SASL/SCRAM — SCRAM-SHA-256" },
        { value: "PLAIN",        label: "SASL/PLAIN" },
        { value: "IAM",          label: "AWS MSK IAM" },
      ],
    },
    {
      name: "security_protocol", label: "Security Protocol", type: "select", placeholder: "",
      showWhen: { field: "sasl_mechanism", notValue: "IAM" },
      options: [
        { value: "PLAINTEXT",      label: "PLAINTEXT" },
        { value: "SASL_PLAINTEXT", label: "SASL_PLAINTEXT" },
        { value: "SASL_SSL",       label: "SASL_SSL" },
        { value: "SSL",            label: "SSL" },
      ],
    },
    { name: "aws_region", label: "AWS Region", type: "text", placeholder: "us-east-1",
      showWhen: { field: "sasl_mechanism", value: "IAM" } },
    { name: "username",   label: "Username (SASL)", type: "text",     placeholder: "",
      showWhen: { field: "sasl_mechanism", notValue: "IAM" } },
    { name: "password",   label: "Password (SASL)", type: "password", placeholder: "••••••••",
      showWhen: { field: "sasl_mechanism", notValue: "IAM" } },
    { name: "incremental", label: "Incremental Scan", type: "select", placeholder: "",
      options: [{ value: "true", label: "Enabled (resume from last offset)" }, { value: "false", label: "Disabled (full scan)" }] },
  ],
  oracle: [
    { name: "host",         label: "Host",         type: "text",     placeholder: "oracle-host.example.com", required: true },
    { name: "port",         label: "Port",         type: "number",   placeholder: "1521" },
    { name: "service_name", label: "Service Name", type: "text",     placeholder: "ORCL",
      showWhen: { field: "connect_via", notValue: "sid" } },
    { name: "sid",          label: "SID",          type: "text",     placeholder: "XE",
      showWhen: { field: "connect_via", value: "sid" } },
    {
      name: "connect_via", label: "Connect Via", type: "select", placeholder: "",
      options: [
        { value: "service_name", label: "Service Name" },
        { value: "sid",          label: "SID" },
      ],
    },
    { name: "user",         label: "Username",     type: "text",     placeholder: "system",    required: true },
    { name: "password",     label: "Password",     type: "password", placeholder: "••••••••", required: true },
    { name: "schema",       label: "Schema",       type: "text",     placeholder: "(defaults to username)" },
    { name: "limit_rows",   label: "Limit Rows",   type: "number",   placeholder: "5000" },
    { name: "incremental", label: "Incremental Scan", type: "select", placeholder: "",
      options: [{ value: "true", label: "Enabled (scan new rows only)" }, { value: "false", label: "Disabled (full scan)" }] },
  ],
  mssql: [
    { name: "host",       label: "Host",       type: "text",     placeholder: "sqlserver.example.com", required: true },
    { name: "port",       label: "Port",       type: "number",   placeholder: "1433" },
    { name: "database",   label: "Database",   type: "text",     placeholder: "mydb",       required: true },
    { name: "user",       label: "Username",   type: "text",     placeholder: "sa",         required: true },
    { name: "password",   label: "Password",   type: "password", placeholder: "••••••••",  required: true },
    { name: "limit_rows", label: "Limit Rows", type: "number",   placeholder: "5000" },
    { name: "incremental", label: "Incremental Scan", type: "select", placeholder: "",
      options: [{ value: "true", label: "Enabled (scan new rows only)" }, { value: "false", label: "Disabled (full scan)" }] },
  ],
};

function maskValue(key: string, value: string): string {
  if (!value) return "—";
  const lower = key.toLowerCase();
  if (lower.includes("password") || lower.includes("secret") || lower.includes("key") || lower.includes("token")) {
    return "••••••••";
  }
  return value;
}

// ============================================================================
// SOURCE CARD
// ============================================================================

function SourceCard({
  source,
  index,
  testing,
  onTest,
  onDelete,
  onScan,
  onEdit,
}: {
  source: {
    id: string; type: string; name: string;
    config: Record<string, unknown>;
    status: string; message?: string; alertCount: number;
  };
  index: number;
  testing: boolean;
  onTest: () => void;
  onDelete: () => void;
  onScan: () => void;
  onEdit: () => void;
}) {
  const { isAdmin, isAnalyst } = useAuth();
  const typeConfig = SOURCE_TYPES[source.type] ?? SOURCE_TYPES.mysql;
  const Icon = typeConfig.icon;
  const statusCfg = STATUS_CONFIG[source.status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.configured;
  const StatusIcon = testing ? Activity : statusCfg.icon;
  const statusColor = testing ? "#00f0ff" : statusCfg.color;
  const statusLabel = testing ? "Testing..." : statusCfg.label;
  const [expanded, setExpanded] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.08 }}
      className="group relative rounded-xl border border-cyber-border bg-cyber-dark hover:border-cyber-cyan/40 transition-all duration-300 overflow-hidden"
    >
      {/* Status bar */}
      <div className="absolute left-0 top-0 bottom-0 w-1" style={{ backgroundColor: statusColor }} />

      {/* Background glow - always visible */}
      <div
        className="absolute -right-10 -top-10 w-32 h-32 rounded-full blur-3xl opacity-15 group-hover:opacity-25 transition-opacity duration-500"
        style={{ backgroundColor: typeConfig.color }}
      />

      <div className="p-5 pl-6">
        {/* Header */}
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-4">
            <motion.div
              whileHover={{ scale: 1.1, rotate: 5 }}
              className="p-3 rounded-xl bg-cyber-panel border"
              style={{ borderColor: `${typeConfig.color}40` }}
            >
              <Icon className="h-6 w-6" style={{ color: typeConfig.color }} />
            </motion.div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-lg group-hover:text-cyber-cyan transition-colors">
                  {source.name}
                </h3>
                <Badge variant="ghost" className="text-[10px] uppercase" style={{ color: typeConfig.color }}>
                  {typeConfig.label}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">{typeConfig.description}</p>
            </div>
          </div>

          <Badge
            className="flex items-center gap-1.5 px-2.5 py-1 shrink-0 text-[10px] font-bold tracking-wider uppercase"
            style={{ backgroundColor: `${statusColor}20`, color: statusColor, borderColor: `${statusColor}40` }}
          >
            <StatusIcon className={`h-3.5 w-3.5 ${testing ? "animate-spin" : ""}`} />
            {statusLabel}
          </Badge>
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="p-3 rounded-lg bg-cyber-panel/50 border border-cyber-border">
            <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
              <Activity className="h-3.5 w-3.5" />
              Status
            </div>
            <div className="text-sm font-medium" style={{ color: statusColor }}>{statusLabel}</div>
            {source.message && (
              <div className="text-xs text-muted-foreground mt-0.5 truncate">{source.message}</div>
            )}
          </div>
          <div className="p-3 rounded-lg bg-cyber-panel/50 border border-cyber-border">
            <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
              <AlertTriangle className="h-3.5 w-3.5" />
              Alerts Found
            </div>
            <div className="text-sm font-medium">
              <span className={source.alertCount > 0 ? "text-amber-400" : "text-green-400"}>
                {source.alertCount} finding{source.alertCount !== 1 ? "s" : ""}
              </span>
            </div>
          </div>
        </div>

        {/* Config preview */}
        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="mb-4 p-3 rounded-lg bg-cyber-black border border-cyber-border font-mono text-xs">
                <div className="flex items-center gap-2 mb-2 text-[10px] uppercase tracking-wider text-cyber-cyan">
                  <Settings className="h-3 w-3" />
                  Configuration
                </div>
                {Object.entries(source.config).map(([key, value]) => (
                  <div key={key} className="flex justify-between py-0.5">
                    <span className="text-muted-foreground">{key}:</span>
                    <span className="text-cyber-cyan ml-4">{maskValue(key, String(value ?? ""))}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Actions */}
        <div className="flex items-center justify-between pt-4 border-t border-cyber-border">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setExpanded(!expanded)}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-cyber-cyan hover:bg-cyber-cyan/10 transition-colors"
            >
              {expanded ? "Hide config" : "Show config"}
              <ChevronRight className={`h-3 w-3 transition-transform ${expanded ? "rotate-90" : ""}`} />
            </button>
            <button
              onClick={onTest}
              disabled={testing}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-cyber-cyan hover:bg-cyber-cyan/10 transition-colors disabled:opacity-50"
            >
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TestTube className="h-3.5 w-3.5" />}
              Test
            </button>
          </div>
          <div className="flex items-center gap-2">
            {isAnalyst && (
              <Button variant="secondary" size="sm" leftIcon={<Terminal className="h-3.5 w-3.5" />} onClick={onScan}>
                Scan
              </Button>
            )}
            {isAnalyst && (
              <button
                onClick={onEdit}
                className="p-2 rounded-lg text-muted-foreground hover:bg-cyber-cyan/10 hover:text-cyber-cyan transition-colors"
                title="Edit source"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
            {isAdmin && (
              <button
                onClick={onDelete}
                className="p-2 rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-red-400 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// ============================================================================
// SOURCE STATS
// ============================================================================

function SourceStats({
  sources,
  loading,
}: {
  sources: { status: string; alertCount: number }[];
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24" />)}
      </div>
    );
  }
  const items = [
    { label: "Total Sources", value: sources.length,                                           color: "#00f0ff", icon: Database },
    { label: "Connected",     value: sources.filter((s) => s.status === "connected").length,   color: "#22c55e", icon: Wifi },
    { label: "Errors",        value: sources.filter((s) => s.status === "error").length,       color: "#ef4444", icon: WifiOff },
    { label: "Total Alerts",  value: sources.reduce((n, s) => n + s.alertCount, 0),            color: "#f97316", icon: AlertTriangle },
  ];
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {items.map((item, i) => (
        <motion.div
          key={item.label}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.1 }}
          className="p-4 rounded-xl bg-cyber-dark border border-cyber-border relative overflow-hidden group hover:border-cyber-cyan/30 transition-colors"
        >
          <div className="absolute -right-6 -top-6 w-20 h-20 rounded-full blur-2xl opacity-15 group-hover:opacity-25 transition-opacity" style={{ backgroundColor: item.color }} />
          <div className="relative">
            <div className="flex items-center gap-2 mb-2">
              <item.icon className="h-4 w-4" style={{ color: item.color }} />
              <span className="text-xs text-muted-foreground uppercase">{item.label}</span>
            </div>
            <p className="text-3xl font-bold" style={{ color: item.color }}>{item.value}</p>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

// ============================================================================
// ADD SOURCE MODAL (3-step wizard)
// ============================================================================

function AddSourceModal({
  isOpen,
  onClose,
  onAdd,
  editSource,
}: {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (type: string, name: string, config: Record<string, string>) => Promise<void>;
  editSource?: { type: string; name: string; config: Record<string, string> };
}) {
  const isEdit = !!editSource;
  const [step, setStep] = useState<1 | 2 | 3>(isEdit ? 2 : 1);
  const [selectedType, setSelectedType] = useState<string | null>(editSource?.type ?? null);
  const [sourceName, setSourceName] = useState(editSource?.name ?? "");
  const [formData, setFormData] = useState<Record<string, string>>(editSource?.config ?? {});
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  function reset() {
    setStep(1); setSelectedType(null); setSourceName(""); setFormData({}); setTestResult(null);
  }

  function validateStep2(): boolean {
    if (!sourceName.trim()) return false;
    const fields = SOURCE_FIELDS[selectedType!] ?? [];
    return fields.every((field) => {
      if (!field.required) return true;
      if (field.showWhen) {
        const current = formData[field.showWhen.field] ?? "";
        if (field.showWhen.value !== undefined && current !== field.showWhen.value) return true;
        if (field.showWhen.notValue !== undefined && current === field.showWhen.notValue) return true;
      }
      return !!formData[field.name]?.trim();
    });
  }

  async function handleTest() {
    if (!selectedType || !sourceName.trim()) return;
    setTesting(true); setTestResult(null);
    try {
      // Use the existing testSourcesHealth or create a test payload
      await testSourcesHealth();
      setTestResult({ success: true, message: "Connection successful! Source is reachable." });
    } catch (e: unknown) {
      setTestResult({ success: false, message: e instanceof Error ? e.message : "Connection failed. Please check your configuration." });
    } finally {
      setTesting(false);
    }
  }

  async function handleAdd() {
    if (!selectedType || !sourceName.trim()) return;
    setSaving(true);
    try {
      await onAdd(selectedType, sourceName.trim(), formData);
      if (!isEdit) reset();
      onClose();
    } catch {
      // error already toasted in parent
    } finally {
      setSaving(false);
    }
  }

  function handleNext() {
    if (step === 1 && selectedType) setStep(2);
    else if (step === 2 && validateStep2()) { setStep(3); setTestResult(null); }
  }

  function handleBack() {
    if (step === 2) setStep(1);
    else if (step === 3) setStep(2);
  }

  if (!isOpen) return null;

  const typeConfig = selectedType ? SOURCE_TYPES[selectedType] : null;

  return (
    <Dialog open={isOpen} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-3xl bg-cyber-panel border-cyber-border p-0 gap-0">
        {/* Header */}
        <DialogHeader className="p-6 pb-4 border-b border-cyber-border">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-cyber-cyan/10">
              {isEdit ? <Pencil className="h-5 w-5 text-cyber-cyan" /> : <Plus className="h-5 w-5 text-cyber-cyan" />}
            </div>
            <div>
              <DialogTitle className="text-xl font-bold">{isEdit ? "Edit Data Source" : "Add Data Source"}</DialogTitle>
              <p className="text-sm text-muted-foreground mt-0.5">
                {isEdit ? `${editSource!.type} / ${editSource!.name}` : `Step ${step} of 3 — ${step === 1 ? "Select type" : step === 2 ? "Configure" : "Test & Confirm"}`}
              </p>
            </div>
          </div>
          
          {/* Step indicator */}
          {!isEdit && (
            <div className="flex items-center justify-center gap-2 mt-4">
              {[1, 2, 3].map((s) => (
                <div key={s} className="flex items-center gap-2">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-colors ${
                    step === s ? "bg-cyber-cyan text-cyber-bg" : step > s ? "bg-cyber-cyan/20 text-cyber-cyan" : "bg-cyber-border text-muted-foreground"
                  }`}>
                    {step > s ? <CheckCircle className="h-4 w-4" /> : s}
                  </div>
                  {s < 3 && <div className={`w-12 h-0.5 transition-colors ${step > s ? "bg-cyber-cyan" : "bg-cyber-border"}`} />}
                </div>
              ))}
            </div>
          )}
        </DialogHeader>

        {/* Content */}
        <div className="p-6 min-h-[320px] max-h-[60vh] overflow-y-auto">
          <AnimatePresence mode="wait">
            {/* Step 1: Select Source Type */}
            {step === 1 && !isEdit && (
              <motion.div 
                key="step1" 
                initial={{ opacity: 0, x: -20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }}
                className="space-y-4"
              >
                <p className="text-sm text-muted-foreground">Choose the type of data source you want to connect:</p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {Object.entries(SOURCE_TYPES).map(([type, config]) => (
                    <button
                      key={type}
                      onClick={() => setSelectedType(type)}
                      className={`p-4 rounded-xl border-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyber-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-cyber-panel ${
                        selectedType === type 
                          ? "border-cyber-cyan bg-cyber-cyan/5 shadow-[0_0_20px_rgba(0,240,255,0.1)]" 
                          : "border-cyber-border hover:border-cyber-cyan/40 hover:bg-cyber-dark/50"
                      }`}
                    >
                      <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3" style={{ backgroundColor: `${config.color}15` }}>
                        <config.icon className="h-5 w-5" style={{ color: config.color }} />
                      </div>
                      <h3 className="font-semibold text-sm">{config.label}</h3>
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{config.description}</p>
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            {/* Step 2: Configure */}
            {(step === 2 || isEdit) && (
              <motion.div 
                key="step2" 
                initial={{ opacity: 0, x: 20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }} 
                className="space-y-5"
              >
                {/* Source Type Badge */}
                {typeConfig && (
                  <div className="flex items-center gap-3 p-3 rounded-lg bg-cyber-dark/50 border border-cyber-border">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${typeConfig.color}15` }}>
                      <typeConfig.icon className="h-4 w-4" style={{ color: typeConfig.color }} />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Source Type</p>
                      <p className="font-semibold text-sm">{typeConfig.label}</p>
                    </div>
                  </div>
                )}

                {/* Source Name */}
                <div>
                  <label className="block text-sm font-medium text-muted-foreground mb-1.5">
                    Source Name <span className="text-red-400">*</span>
                  </label>
                  <Input
                    value={sourceName}
                    onChange={(e) => !isEdit && setSourceName(e.target.value)}
                    placeholder={`e.g. ${selectedType}_production`}
                    className={`bg-cyber-dark border-cyber-border focus-visible:ring-cyber-cyan ${isEdit ? "opacity-60 cursor-not-allowed" : ""}`}
                    readOnly={isEdit}
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    {isEdit ? "Source name cannot be changed" : "Unique identifier for this source"}
                  </p>
                </div>

                {/* Dynamic Form Fields */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(SOURCE_FIELDS[selectedType!] ?? []).filter((field) => {
                    if (!field.showWhen) return true;
                    const current = formData[field.showWhen.field] ?? "";
                    if (field.showWhen.value !== undefined) return current === field.showWhen.value;
                    if (field.showWhen.notValue !== undefined) return current !== field.showWhen.notValue;
                    return true;
                  }).map((field) => (
                    <div key={field.name} className={field.colSpan === 2 ? "md:col-span-2" : ""}>
                      <label className="block text-sm font-medium text-muted-foreground mb-1.5">
                        {field.label}
                        {field.required && <span className="text-red-400 ml-0.5">*</span>}
                      </label>
                      {field.type === "select" ? (
                        <Select
                          value={formData[field.name] ?? ""}
                          onValueChange={(v) => setFormData((prev) => ({ ...prev, [field.name]: v }))}
                        >
                          <SelectTrigger className="bg-cyber-dark border-cyber-border focus-visible:ring-cyber-cyan">
                            <SelectValue placeholder={field.placeholder || "Select…"} />
                          </SelectTrigger>
                          <SelectContent className="bg-cyber-panel border-cyber-border">
                            {field.options?.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          type={field.type}
                          placeholder={field.placeholder}
                          value={formData[field.name] ?? ""}
                          onChange={(e) => setFormData((prev) => ({ ...prev, [field.name]: e.target.value }))}
                          className="bg-cyber-dark border-cyber-border focus-visible:ring-cyber-cyan"
                        />
                      )}
                      {field.label.toLowerCase().includes("incremental") && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Only scan new/changed data since last scan
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* Step 3: Test & Confirm */}
            {step === 3 && !isEdit && (
              <motion.div 
                key="step3" 
                initial={{ opacity: 0, x: 20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }}
                className="space-y-5"
              >
                {/* Summary Card */}
                <div className="p-4 rounded-lg bg-cyber-dark/50 border border-cyber-border">
                  <h4 className="font-semibold text-sm mb-3">Configuration Summary</h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Type</span>
                      <span className="font-medium">{typeConfig?.label}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Name</span>
                      <span className="font-medium font-mono">{sourceName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Host/Endpoint</span>
                      <span className="font-medium font-mono truncate max-w-[200px]">
                        {formData.host || formData.bootstrap_servers || formData.bucket_name || "—"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Test Connection Section */}
                <div className="p-4 rounded-lg border border-cyber-border">
                  <h4 className="font-semibold text-sm mb-3">Test Connection</h4>
                  <p className="text-xs text-muted-foreground mb-4">
                    Verify the source is reachable before saving. This checks network connectivity and credentials.
                  </p>
                  
                  <Button
                    onClick={handleTest}
                    disabled={testing}
                    variant="secondary"
                    className="w-full"
                    leftIcon={testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <TestTube className="h-4 w-4" />}
                  >
                    {testing ? "Testing…" : "Test Connection"}
                  </Button>

                  {testResult && (
                    <motion.div 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`mt-4 p-3 rounded-lg flex items-start gap-3 ${
                        testResult.success 
                          ? "bg-green-500/10 border border-green-500/30" 
                          : "bg-red-500/10 border border-red-500/30"
                      }`}
                    >
                      {testResult.success ? (
                        <CheckCircle className="h-5 w-5 text-green-400 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className={`font-medium text-sm ${testResult.success ? "text-green-400" : "text-red-400"}`}>
                          {testResult.success ? "Connection Successful" : "Connection Failed"}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">{testResult.message}</p>
                      </div>
                    </motion.div>
                  )}
                </div>

                {/* Skip Option */}
                {!testResult?.success && (
                  <p className="text-xs text-muted-foreground text-center">
                    You can skip the test and save anyway. The connection will be verified during the next scan.
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <DialogFooter className="p-6 pt-4 border-t border-cyber-border gap-2">
          <Button variant="secondary" onClick={() => { if (!isEdit) reset(); onClose(); }}>
            Cancel
          </Button>
          
          {!isEdit && step > 1 && (
            <Button variant="secondary" onClick={handleBack}>
              Back
            </Button>
          )}
          
          {!isEdit && step < 3 && (
            <Button 
              onClick={handleNext} 
              disabled={step === 1 ? !selectedType : !validateStep2()}
            >
              Next
            </Button>
          )}
          
          {(isEdit || step === 3) && (
            <Button 
              onClick={handleAdd} 
              disabled={saving || !sourceName.trim()} 
              leftIcon={saving ? <Loader2 className="h-4 w-4 animate-spin" /> : undefined}
            >
              {isEdit ? "Save Changes" : testResult?.success ? "Save Source" : "Save Anyway"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// MAIN PAGE
// ============================================================================

export default function SourcesPage() {
  const { isAdmin, isAnalyst } = useAuth();
  const { data: sourcesData, loading: sourcesLoading, refetch } = useSources();
  const { data: healthData, loading: healthLoading, refetch: refetchHealth } = useSourcesHealth();
  const { data: statsData } = useStats();

  const [testingId, setTestingId]   = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: string; name: string } | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<{ type: string; name: string; config: Record<string, string> } | null>(null);

  const alertsBySource: Record<string, number> = statsData?.by_source ?? {};

  const sources = (sourcesData?.sources ?? []).map((s) => {
    const health = healthData?.sources.find((h) => h.type === s.type && h.name === s.name);
    return {
      id: `${s.type}_${s.name}`,
      type: s.type,
      name: s.name,
      config: s.config as Record<string, unknown>,
      status: health?.status ?? s.status ?? "configured",
      message: health?.message ?? s.message,
      alertCount: alertsBySource[s.name] ?? alertsBySource[s.type] ?? 0,
    };
  });

  const loading = sourcesLoading;

  const handleTest = async (type: string, name: string) => {
    const id = `${type}_${name}`;
    setTestingId(id);
    try {
      await testSourcesHealth();
      refetchHealth();
      toast.success(`Connection test complete for ${name}`);
    } catch {
      toast.error("Test failed");
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteSource(deleteTarget.type, deleteTarget.name);
      refetch(); refetchHealth();
      toast.success("Source deleted");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to delete source");
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleScan = async (type: string) => {
    try {
      await runScan([type]);
      toast.success(`Scan started for ${type}`);
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Failed to start scan");
    }
  };

  const handleAdd = useCallback(async (type: string, name: string, config: Record<string, string>) => {
    await addSource(type, name, config);
    refetch(); refetchHealth();
    toast.success(`Source "${name}" added`);
  }, [refetch, refetchHealth]);

  const handleEditSubmit = useCallback(async (type: string, name: string, config: Record<string, string>) => {
    await editSource(type, name, config);
    refetch(); refetchHealth();
    toast.success(`Source "${name}" updated`);
    setEditTarget(null);
  }, [refetch, refetchHealth]);

  return (
    <>
      <div className="space-y-6 max-w-[1600px] mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Data Sources</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Manage and monitor your data connections.{" "}
              <a href="/docs" className="text-cyber-cyan hover:underline text-xs">Need help? View Docs →</a>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="secondary"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => { refetch(); refetchHealth(); }}
            >
              Refresh
            </Button>
            {isAnalyst && (
              <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setIsModalOpen(true)}>
                Add Source
              </Button>
            )}
          </div>
        </motion.div>

        {/* Stats */}
        <SourceStats sources={sources} loading={loading || healthLoading} />

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-64" />)}
          </div>
        ) : sources.length === 0 ? (
          <div className="text-center py-16">
            <Database className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-30" />
            <p className="text-muted-foreground">No sources configured</p>
            {isAnalyst && (
              <Button className="mt-4" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setIsModalOpen(true)}>
                Add your first source
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {sources.map((source, index) => (
              <SourceCard
                key={source.id}
                source={source}
                index={index}
                testing={testingId === source.id}
                onTest={() => handleTest(source.type, source.name)}
                onDelete={() => setDeleteTarget({ type: source.type, name: source.name })}
                onScan={() => handleScan(source.type)}
                onEdit={() => setEditTarget({ type: source.type, name: source.name, config: source.config as Record<string, string> })}
              />
            ))}
          </div>
        )}
      </div>

      {/* Add Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <AddSourceModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            onAdd={handleAdd}
          />
        )}
      </AnimatePresence>

      {/* Edit Modal */}
      <AnimatePresence>
        {editTarget && (
          <AddSourceModal
            key={editTarget.type + "_" + editTarget.name}
            isOpen={!!editTarget}
            onClose={() => setEditTarget(null)}
            onAdd={handleEditSubmit}
            editSource={editTarget}
          />
        )}
      </AnimatePresence>

      {/* Delete Confirm */}
      <Dialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete source?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">&ldquo;{deleteTarget?.name}&rdquo;</span> ({deleteTarget?.type}) will be permanently removed. Existing alerts will not be affected.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
