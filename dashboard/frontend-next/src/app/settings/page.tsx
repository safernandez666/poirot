"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  useNotifications,
  updateNotificationChannel,
  testNotificationChannel,
  useOllamaConfig,
  updateOllamaConfig,
  fetchOllamaModels,
  useSchedulerJobs,
  createSchedulerJob,
  deleteSchedulerJob,
} from "@/hooks/use-api";
import type { SchedulerJob } from "@/types";
import type { NotificationChannel, OllamaConfig } from "@/types";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Mail,
  MessageSquare,
  Globe,
  Send,
  Save,
  Loader2,
  Plug,
  Bot,
  Clock,
  Bell,
  Cpu,
  Trash2,
  Shield,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Settings,
  Plus,
} from "lucide-react";
import { toast } from "sonner";

// ============================================================================
// TYPES
// ============================================================================

const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

const SEVERITY_BADGE_CLASS: Record<string, string> = {
  CRITICAL: "border-red-600 text-red-500",
  HIGH: "border-orange-500 text-orange-400",
  MEDIUM: "border-yellow-500 text-yellow-400",
  LOW: "border-green-500 text-green-400",
};

// ============================================================================
// CUSTOM BEE ICON (TheHive)
// ============================================================================

const BeeIcon = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <svg
    className={className}
    style={style}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 2a4 4 0 0 0-4 4c0 2.5 2 4 4 5 2-1 4-2.5 4-5a4 4 0 0 0-4-4z" />
    <path d="M8 10c-2 0-4 2-4 4s2 4 4 4" />
    <path d="M16 10c2 0 4 2 4 4s-2 4-4 4" />
    <path d="M8 14h8" />
    <path d="M8 17h8" />
    <path d="M6 8l-2 3" />
    <path d="M18 8l2 3" />
  </svg>
);

// ============================================================================
// FIELD DEFINITIONS
// ============================================================================

const SMTP_FIELDS = [
  { name: "host", label: "SMTP Host", type: "text", placeholder: "smtp.gmail.com" },
  { name: "port", label: "Port", type: "number", placeholder: "587" },
  { name: "username", label: "User", type: "text", placeholder: "user@example.com" },
  { name: "password", label: "Password", type: "password", placeholder: "********" },
  { name: "from_address", label: "From Address", type: "text", placeholder: "alerts@example.com" },
  { name: "from_name", label: "From Name", type: "text", placeholder: "Poirot Security" },
  { name: "to_addresses", label: "Recipients (comma-separated)", type: "text", placeholder: "admin@example.com, security@example.com" },
];

const SLACK_FIELDS = [
  { name: "webhook_url", label: "Webhook URL", type: "text", placeholder: "https://hooks.slack.com/services/..." },
];

const TEAMS_FIELDS = [
  { name: "webhook_url", label: "Webhook URL", type: "text", placeholder: "https://outlook.office.com/webhook/..." },
];

const WEBHOOK_FIELDS = [
  { name: "url", label: "URL", type: "text", placeholder: "https://api.example.com/alerts" },
  { name: "method", label: "HTTP Method", type: "text", placeholder: "POST" },
];

const THEHIVE_FIELDS = [
  { name: "url", label: "TheHive URL", type: "text", placeholder: "http://thehive:9000" },
  { name: "api_key", label: "API Key", type: "password", placeholder: "Your TheHive API key" },
];

const CHANNEL_FIELDS: Record<string, typeof SMTP_FIELDS> = {
  thehive: THEHIVE_FIELDS,
  smtp: SMTP_FIELDS,
  slack: SLACK_FIELDS,
  teams: TEAMS_FIELDS,
  webhook: WEBHOOK_FIELDS,
};

const CHANNEL_META: Record<string, { label: string; icon: React.ElementType; color: string; description: string }> = {
  thehive: { label: "TheHive", icon: BeeIcon, color: "#f97316", description: "SOAR integration — automatic case creation" },
  smtp: { label: "SMTP (Email)", icon: Mail, color: "#3b82f6", description: "Send reports via email" },
  slack: { label: "Slack", icon: MessageSquare, color: "#a855f7", description: "Notifications via Slack webhook" },
  teams: { label: "Microsoft Teams", icon: MessageSquare, color: "#0ea5e9", description: "Notifications via Microsoft Teams webhook" },
  webhook: { label: "Webhook", icon: Globe, color: "#22c55e", description: "Generic POST/PUT to any URL" },
};

const INTERVAL_OPTIONS = [
  { value: "1", label: "Every 1 hour" },
  { value: "6", label: "Every 6 hours" },
  { value: "12", label: "Every 12 hours" },
  { value: "24", label: "Every 24 hours (daily)" },
  { value: "168", label: "Every 168 hours (weekly)" },
];

function getDefaultChannel(name: string): NotificationChannel {
  const base: NotificationChannel = { enabled: false, severity_filter: ["CRITICAL", "HIGH", "MEDIUM"] };
  if (name === "thehive") {
    return { ...base, url: "http://thehive:9000", api_key: "", create_cases: true, severity_filter: ["CRITICAL", "HIGH"] };
  }
  if (name === "smtp") {
    return { ...base, host: "", port: 587, use_tls: true, username: "", password: "", from_address: "", from_name: "", to_addresses: "", severity_filter: ["CRITICAL", "HIGH"] };
  }
  if (name === "slack" || name === "teams") {
    return { ...base, webhook_url: "" };
  }
  return { ...base, url: "", method: "POST", headers: { "Content-Type": "application/json" }, severity_filter: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] };
}

// ============================================================================
// UTILITY COMPONENTS
// ============================================================================

function Toggle({ enabled, onChange }: { enabled: boolean; onChange: () => void }) {
  return (
    <button
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-300 ${
        enabled ? "bg-cyber-cyan" : "bg-cyber-border"
      }`}
    >
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 500, damping: 30 }}
        className="inline-block h-4 w-4 rounded-full bg-white shadow-sm"
        style={{ x: enabled ? 24 : 4 }}
      />
    </button>
  );
}

function StatusDot({ status }: { status: string }) {
  const colors: Record<string, string> = {
    connected: "#22c55e",
    healthy: "#22c55e",
    warning: "#eab308",
    error: "#ef4444",
    not_configured: "#6b7280",
  };
  const color = colors[status] ?? colors.not_configured;
  const pulse = status === "connected" || status === "healthy";

  return (
    <span className="relative flex h-2 w-2">
      {pulse && (
        <span
          className="absolute inline-flex h-full w-full rounded-full animate-ping opacity-75"
          style={{ backgroundColor: color }}
        />
      )}
      <span
        className="relative inline-flex h-2 w-2 rounded-full"
        style={{ backgroundColor: color }}
      />
    </span>
  );
}

// ============================================================================
// NOTIFICATION CHANNEL CARD
// ============================================================================

function ChannelCard({
  channelKey,
  localChannels,
  saving,
  testing,
  onToggle,
  onSave,
  onTest,
  updateField,
  toggleSeverity,
}: {
  channelKey: string;
  localChannels: Record<string, NotificationChannel>;
  saving: string | null;
  testing: string | null;
  onToggle: (key: string) => void;
  onSave: (key: string) => void;
  onTest: (key: string) => void;
  updateField: (channel: string, field: string, value: unknown) => void;
  toggleSeverity: (channel: string, severity: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const meta = CHANNEL_META[channelKey];
  const fields = CHANNEL_FIELDS[channelKey] ?? [];
  const channel = localChannels[channelKey];
  const Icon = meta.icon;
  const isEnabled = channel?.enabled ?? false;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-xl border transition-all duration-300 ${
        isEnabled
          ? "border-cyber-border hover:border-cyber-cyan/40 bg-cyber-dark"
          : "border-cyber-border/50 bg-cyber-dark/60"
      }`}
    >
      {/* Header */}
      <div className="flex items-center gap-3 p-4">
        <div
          className="p-2.5 rounded-lg bg-cyber-panel flex-shrink-0"
          style={{ borderLeft: `3px solid ${meta.color}` }}
        >
          <Icon className="h-4 w-4" style={{ color: meta.color }} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-medium text-sm">{meta.label}</h3>
            {isEnabled && <StatusDot status="connected" />}
          </div>
          <p className="text-xs text-muted-foreground truncate">{meta.description}</p>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={() => setExpanded(!expanded)}
            className="px-2 py-1 text-xs text-muted-foreground hover:text-cyber-cyan hover:bg-cyber-cyan/10 rounded transition-colors"
          >
            {expanded ? "Collapse" : "Configure"}
          </button>
          <Toggle enabled={isEnabled} onChange={() => onToggle(channelKey)} />
        </div>
      </div>

      {/* Expanded Config */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 border-t border-cyber-border pt-4 space-y-4">
              {/* Fields */}
              <div className="grid gap-3 sm:grid-cols-2">
                {fields.map((field) => (
                  <div key={field.name} className={`space-y-1 ${field.name === "to_addresses" || field.name === "webhook_url" || field.name === "url" ? "sm:col-span-2" : ""}`}>
                    <label className="text-xs text-muted-foreground">{field.label}</label>
                    <Input
                      type={field.type}
                      placeholder={field.placeholder}
                      value={(channel as any)?.[field.name] ?? ""}
                      onChange={(e) =>
                        updateField(channelKey, field.name, field.type === "number" ? Number(e.target.value) : e.target.value)
                      }
                      className="bg-cyber-panel border-cyber-border text-sm h-8"
                    />
                  </div>
                ))}
                {channelKey === "smtp" && (
                  <div className="sm:col-span-2 flex items-center gap-2">
                    <Checkbox
                      id={`${channelKey}-tls`}
                      checked={channel?.use_tls ?? true}
                      onCheckedChange={(v) => updateField(channelKey, "use_tls", !!v)}
                    />
                    <label htmlFor={`${channelKey}-tls`} className="text-xs text-muted-foreground cursor-pointer">
                      Use TLS
                    </label>
                  </div>
                )}
              </div>

              {/* Severity filter */}
              <div className="space-y-2">
                <label className="text-xs text-muted-foreground">Severity filter</label>
                <div className="flex flex-wrap gap-2">
                  {SEVERITIES.map((sev) => {
                    const checked = channel?.severity_filter?.includes(sev) ?? false;
                    return (
                      <button
                        key={sev}
                        onClick={() => toggleSeverity(channelKey, sev)}
                        className={`px-2 py-0.5 rounded text-xs border transition-colors ${
                          checked
                            ? SEVERITY_BADGE_CLASS[sev] + " bg-cyber-panel"
                            : "border-cyber-border text-muted-foreground"
                        }`}
                      >
                        {sev}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2 pt-1">
                <Button
                  size="sm"
                  onClick={() => onSave(channelKey)}
                  disabled={saving === channelKey}
                  leftIcon={saving === channelKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                >
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onTest(channelKey)}
                  disabled={testing === channelKey || !isEnabled}
                  leftIcon={testing === channelKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                >
                  {channelKey === "thehive" ? "Connect" : "Send Test"}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ============================================================================
// SCHEDULER JOB CARD
// ============================================================================

function JobCard({
  job,
  onDelete,
  deletingId,
}: {
  job: SchedulerJob;
  onDelete: (job: SchedulerJob) => void;
  deletingId: string | null;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-center justify-between p-4 rounded-xl border border-cyber-border bg-cyber-dark hover:border-cyber-cyan/30 transition-all"
    >
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-cyber-panel border-l-2 border-cyber-cyan">
          <Clock className="h-4 w-4 text-cyber-cyan" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-medium text-sm">{job.name}</span>
            <span className="px-1.5 py-0.5 rounded bg-cyber-panel border border-cyber-border text-xs font-mono text-cyber-cyan">
              {job.schedule_type === "interval" ? `every ${job.interval_hours}h` : job.cron_expression}
            </span>
          </div>
          <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
            <span>Sources: {job.sources.length > 0 ? job.sources.join(", ") : "All"}</span>
            {job.next_run && (
              <>
                <span>·</span>
                <span>Next: {new Date(job.next_run).toLocaleString()}</span>
              </>
            )}
          </div>
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => onDelete(job)}
        disabled={deletingId === job.id}
        className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
      >
        {deletingId === job.id ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Trash2 className="h-4 w-4" />
        )}
      </Button>
    </motion.div>
  );
}

// ============================================================================
// MAIN PAGE
// ============================================================================

type Tab = "integrations" | "notifications" | "automations";

const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: "integrations", label: "Integrations", icon: Plug },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "automations", label: "Automations", icon: Cpu },
];

export default function SettingsPage() {
  const { data, loading, refetch } = useNotifications();
  const { data: ollamaData, loading: ollamaLoading } = useOllamaConfig();

  const hasLoaded = useRef(false);
  const [localChannels, setLocalChannels] = useState<Record<string, NotificationChannel>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("integrations");

  // Ollama
  const [ollamaConfig, setOllamaConfig] = useState<OllamaConfig>({ enabled: false, url: "http://ollama:11434", model: "llama3.2:3b" });
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [savingOllama, setSavingOllama] = useState(false);

  // Scheduler
  const { data: jobsData, loading: jobsLoading, refetch: refetchJobs } = useSchedulerJobs();
  const [showNewJobForm, setShowNewJobForm] = useState(false);
  const [newJobName, setNewJobName] = useState("");
  const [newJobType, setNewJobType] = useState<"interval" | "cron">("interval");
  const [newJobInterval, setNewJobInterval] = useState("24");
  const [newJobCronDay, setNewJobCronDay] = useState("1");
  const [newJobCronHour, setNewJobCronHour] = useState("9");
  const [newJobSources, setNewJobSources] = useState<string[]>([]);
  const [savingJob, setSavingJob] = useState(false);
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null);
  const [jobToDelete, setJobToDelete] = useState<SchedulerJob | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  useEffect(() => {
    if (data?.channels) {
      hasLoaded.current = true;
      const merged: Record<string, NotificationChannel> = {};
      for (const name of ["thehive", "smtp", "slack", "teams", "webhook"]) {
        merged[name] = { ...getDefaultChannel(name), ...data.channels[name] };
      }
      setLocalChannels(merged);
    }
  }, [data]);

  useEffect(() => {
    if (ollamaData) {
      setOllamaConfig({
        enabled: ollamaData.enabled ?? false,
        url: ollamaData.url || "http://ollama:11434",
        model: ollamaData.model || "llama3.2:3b",
      });
    }
  }, [ollamaData]);

  const updateField = (channel: string, field: string, value: unknown) => {
    setLocalChannels((prev) => ({
      ...prev,
      [channel]: { ...prev[channel], [field]: value },
    }));
  };

  const toggleSeverity = (channel: string, severity: string) => {
    setLocalChannels((prev) => {
      const current = prev[channel]?.severity_filter || [];
      const next = current.includes(severity)
        ? current.filter((s) => s !== severity)
        : [...current, severity];
      return { ...prev, [channel]: { ...prev[channel], severity_filter: next } };
    });
  };

  const handleToggleChannel = (key: string) => {
    updateField(key, "enabled", !localChannels[key]?.enabled);
  };

  const handleSave = async (channel: string) => {
    setSaving(channel);
    try {
      const result = await updateNotificationChannel(channel, localChannels[channel]);
      toast.success(`"${CHANNEL_META[channel].label}" saved`);
      if (result?.restart_required) {
        toast.message("Restart required", {
          description: "Restart containers to apply changes.",
        });
      }
    } catch (err: any) {
      toast.error(err.message || "Error saving");
    } finally {
      setSaving(null);
    }
  };

  const handleTest = async (channel: string) => {
    setTesting(channel);
    try {
      const result = await testNotificationChannel(channel, localChannels[channel]);
      if (result.status === "sent") {
        if (channel === "thehive") {
          toast.success(`Connected to "${CHANNEL_META[channel].label}"`);
        } else {
          toast.success(`Test sent via "${CHANNEL_META[channel].label}"`);
        }
      } else {
        toast.error(`Error: ${result.error || "Connection failed"}`);
      }
    } catch (err: any) {
      toast.error(err.message || "Connection error");
    } finally {
      setTesting(null);
    }
  };

  const handleLoadModels = async () => {
    setLoadingModels(true);
    try {
      const result = await fetchOllamaModels(ollamaConfig.url);
      setOllamaModels(result.models || []);
      if (result.models?.length > 0) {
        toast.success(`${result.models.length} models found`);
      } else {
        toast.warning("No models found on the server");
      }
    } catch {
      toast.error("Could not connect to Ollama");
      setOllamaModels([]);
    } finally {
      setLoadingModels(false);
    }
  };

  const handleSaveOllama = async () => {
    setSavingOllama(true);
    try {
      const result = await updateOllamaConfig(ollamaConfig);
      toast.success("Ollama configuration saved");
      if (result?.restart_required) {
        toast.message("Restart required", { description: "Restart containers to apply changes." });
      }
    } catch (err: any) {
      toast.error(err.message || "Error saving");
    } finally {
      setSavingOllama(false);
    }
  };

  const handleCreateJob = async () => {
    if (!newJobName.trim()) {
      toast.error("Name is required");
      return;
    }
    setSavingJob(true);
    try {
      const job: any = {
        name: newJobName,
        schedule_type: newJobType,
        sources: newJobSources,
        enabled: true,
      };
      if (newJobType === "interval") {
        job.interval_hours = Number(newJobInterval);
      } else {
        job.cron_expression = `0 ${newJobCronHour} * * ${newJobCronDay}`;
      }
      await createSchedulerJob(job);
      toast.success("Task created");
      setShowNewJobForm(false);
      setNewJobName("");
      setNewJobSources([]);
      refetchJobs();
    } catch (err: any) {
      toast.error(err.message || "Error creating task");
    } finally {
      setSavingJob(false);
    }
  };

  const openDeleteModal = (job: SchedulerJob) => {
    setJobToDelete(job);
    setShowDeleteModal(true);
  };

  const handleDeleteJob = async () => {
    if (!jobToDelete) return;
    setDeletingJobId(jobToDelete.id);
    try {
      await deleteSchedulerJob(jobToDelete.id);
      toast.success("Task deleted");
      setShowDeleteModal(false);
      setJobToDelete(null);
      refetchJobs();
    } catch (err: any) {
      toast.error(err.message || "Error deleting");
    } finally {
      setDeletingJobId(null);
    }
  };

  if ((loading || ollamaLoading || jobsLoading) && !hasLoaded.current) {
    return (
      <div className="space-y-6 max-w-[900px] mx-auto">
        <Skeleton className="h-12 w-64 rounded-xl" />
        <Skeleton className="h-10 w-96 rounded-lg" />
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[900px] mx-auto">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Configure integrations, notifications, and scheduled tasks
        </p>
      </motion.div>

      {/* Custom Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-cyber-dark border border-cyber-border w-fit">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
              activeTab === tab.id
                ? "bg-cyber-cyan/20 text-cyber-cyan"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">

        {/* ── INTEGRATIONS TAB ── */}
        {activeTab === "integrations" && (
          <motion.div
            key="integrations"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-4"
          >
            {/* TheHive */}
            <Card className="border-cyber-border">
              <CardHeader
                icon={<BeeIcon className="h-4 w-4" style={{ color: "#f97316" }} />}
                action={
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {localChannels.thehive?.enabled ? "Enabled" : "Disabled"}
                    </span>
                    <Toggle
                      enabled={localChannels.thehive?.enabled ?? false}
                      onChange={() => handleToggleChannel("thehive")}
                    />
                  </div>
                }
              >
                <CardTitle className="text-sm">TheHive</CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-4">
                <p className="text-xs text-muted-foreground -mt-2">
                  SOAR integration — automatic case creation
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {THEHIVE_FIELDS.map((field) => (
                    <div key={field.name} className="space-y-1">
                      <label className="text-xs text-muted-foreground">{field.label}</label>
                      <Input
                        type={field.type}
                        placeholder={field.placeholder}
                        value={(localChannels.thehive as any)?.[field.name] ?? ""}
                        onChange={(e) => updateField("thehive", field.name, e.target.value)}
                        className="bg-cyber-dark border-cyber-border text-sm h-8"
                      />
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-muted-foreground">Severity filter</label>
                  <div className="flex flex-wrap gap-2">
                    {SEVERITIES.map((sev) => {
                      const checked = localChannels.thehive?.severity_filter?.includes(sev) ?? false;
                      return (
                        <button
                          key={sev}
                          onClick={() => toggleSeverity("thehive", sev)}
                          className={`px-2 py-0.5 rounded text-xs border transition-colors ${
                            checked
                              ? SEVERITY_BADGE_CLASS[sev] + " bg-cyber-panel"
                              : "border-cyber-border text-muted-foreground"
                          }`}
                        >
                          {sev}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => handleSave("thehive")}
                    disabled={saving === "thehive"}
                    leftIcon={saving === "thehive" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  >
                    Save
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleTest("thehive")}
                    disabled={testing === "thehive" || !localChannels.thehive?.enabled}
                    leftIcon={testing === "thehive" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}
                  >
                    Connect
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Ollama */}
            <Card className="border-cyber-border">
              <CardHeader
                icon={<Bot className="h-4 w-4 text-cyber-cyan" />}
                action={
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {ollamaConfig.enabled ? "Enabled" : "Disabled"}
                    </span>
                    <Toggle
                      enabled={ollamaConfig.enabled}
                      onChange={() => setOllamaConfig((prev) => ({ ...prev, enabled: !prev.enabled }))}
                    />
                  </div>
                }
              >
                <CardTitle className="text-sm">AI (Ollama)</CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-4">
                <p className="text-xs text-muted-foreground -mt-2">
                  Generates professional HTML emails with contextual analysis using AI
                </p>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Ollama server URL</label>
                  <div className="flex gap-2">
                    <Input
                      type="text"
                      placeholder="http://ollama:11434"
                      value={ollamaConfig.url}
                      onChange={(e) => setOllamaConfig((prev) => ({ ...prev, url: e.target.value }))}
                      className="flex-1 bg-cyber-dark border-cyber-border text-sm h-8"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={handleLoadModels}
                      disabled={loadingModels}
                      leftIcon={loadingModels ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                    >
                      Load Models
                    </Button>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Model</label>
                  {ollamaModels.length > 0 ? (
                    <Select
                      value={ollamaConfig.model}
                      onValueChange={(v) => setOllamaConfig((prev) => ({ ...prev, model: v }))}
                    >
                      <SelectTrigger className="h-8 bg-cyber-dark border-cyber-border text-sm">
                        <SelectValue placeholder="Select model" />
                      </SelectTrigger>
                      <SelectContent>
                        {ollamaModels.map((m) => (
                          <SelectItem key={m} value={m}>{m}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      type="text"
                      placeholder="llama3.2:3b"
                      value={ollamaConfig.model}
                      onChange={(e) => setOllamaConfig((prev) => ({ ...prev, model: e.target.value }))}
                      className="bg-cyber-dark border-cyber-border text-sm h-8"
                    />
                  )}
                </div>
                <Button
                  size="sm"
                  onClick={handleSaveOllama}
                  disabled={savingOllama}
                  leftIcon={savingOllama ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                >
                  Save
                </Button>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* ── NOTIFICATIONS TAB ── */}
        {activeTab === "notifications" && (
          <motion.div
            key="notifications"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-3"
          >
            {(["smtp", "slack", "teams", "webhook"] as const).map((key) => (
              <ChannelCard
                key={key}
                channelKey={key}
                localChannels={localChannels}
                saving={saving}
                testing={testing}
                onToggle={handleToggleChannel}
                onSave={handleSave}
                onTest={handleTest}
                updateField={updateField}
                toggleSeverity={toggleSeverity}
              />
            ))}
          </motion.div>
        )}

        {/* ── AUTOMATIONS TAB ── */}
        {activeTab === "automations" && (
          <motion.div
            key="automations"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-4"
          >
            {/* Existing jobs */}
            {jobsData?.jobs && jobsData.jobs.length > 0 && (
              <div className="space-y-2">
                {jobsData.jobs.map((job) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    onDelete={openDeleteModal}
                    deletingId={deletingJobId}
                  />
                ))}
              </div>
            )}

            {/* Add new job card */}
            <Card className="border-cyber-border">
              <CardHeader
                icon={<Clock className="h-4 w-4 text-cyber-cyan" />}
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowNewJobForm(!showNewJobForm)}
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                  >
                    {showNewJobForm ? "Cancel" : "Add Task"}
                  </Button>
                }
              >
                <CardTitle className="text-sm">Scheduled Tasks</CardTitle>
              </CardHeader>

              <AnimatePresence>
                {showNewJobForm && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <CardContent className="px-4 pb-4 space-y-4 border-t border-cyber-border pt-4">
                      <div className="space-y-1">
                        <label className="text-xs text-muted-foreground">Task Name</label>
                        <Input
                          placeholder="e.g. Daily MySQL scan"
                          value={newJobName}
                          onChange={(e) => setNewJobName(e.target.value)}
                          className="bg-cyber-dark border-cyber-border text-sm h-8"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs text-muted-foreground">Schedule type</label>
                        <Select value={newJobType} onValueChange={(v) => setNewJobType(v as "interval" | "cron")}>
                          <SelectTrigger className="h-8 bg-cyber-dark border-cyber-border text-sm">
                            <SelectValue placeholder="Select type" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="interval">Regular interval</SelectItem>
                            <SelectItem value="cron">Specific schedule</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <label className="text-xs text-muted-foreground">Sources to scan</label>
                        <div className="flex flex-wrap gap-4">
                          {["mysql", "s3"].map((src) => (
                            <div key={src} className="flex items-center gap-2">
                              <Checkbox
                                id={`newjob-${src}`}
                                checked={newJobSources.includes(src)}
                                onCheckedChange={(checked) => {
                                  setNewJobSources(checked
                                    ? [...newJobSources, src]
                                    : newJobSources.filter((s) => s !== src)
                                  );
                                }}
                              />
                              <label
                                htmlFor={`newjob-${src}`}
                                className="text-xs text-muted-foreground cursor-pointer uppercase font-mono"
                              >
                                {src}
                              </label>
                            </div>
                          ))}
                        </div>
                        {newJobSources.length === 0 && (
                          <p className="text-xs text-muted-foreground/70">
                            No source selected = all sources will be scanned.
                          </p>
                        )}
                      </div>

                      {newJobType === "interval" ? (
                        <div className="space-y-1">
                          <label className="text-xs text-muted-foreground">Scan frequency</label>
                          <Select value={newJobInterval} onValueChange={setNewJobInterval}>
                            <SelectTrigger className="h-8 bg-cyber-dark border-cyber-border text-sm">
                              <SelectValue placeholder="Select interval" />
                            </SelectTrigger>
                            <SelectContent>
                              {INTERVAL_OPTIONS.map((opt) => (
                                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-xs text-muted-foreground">Day of week</label>
                            <Select value={newJobCronDay} onValueChange={setNewJobCronDay}>
                              <SelectTrigger className="h-8 bg-cyber-dark border-cyber-border text-sm">
                                <SelectValue placeholder="Day" />
                              </SelectTrigger>
                              <SelectContent>
                                {["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((d, i) => (
                                  <SelectItem key={i} value={String(i)}>{d}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs text-muted-foreground">Hour (24h)</label>
                            <Select value={newJobCronHour} onValueChange={setNewJobCronHour}>
                              <SelectTrigger className="h-8 bg-cyber-dark border-cyber-border text-sm">
                                <SelectValue placeholder="Hour" />
                              </SelectTrigger>
                              <SelectContent>
                                {Array.from({ length: 24 }, (_, i) => (
                                  <SelectItem key={i} value={String(i)}>
                                    {String(i).padStart(2, "0")}:00
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      )}

                      <Button
                        size="sm"
                        onClick={handleCreateJob}
                        disabled={savingJob}
                        leftIcon={savingJob ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                      >
                        Create Task
                      </Button>
                    </CardContent>
                  </motion.div>
                )}
              </AnimatePresence>

              {!showNewJobForm && (!jobsData?.jobs?.length) && (
                <CardContent className="px-4 pb-6 pt-0 text-center">
                  <Clock className="h-8 w-8 mx-auto mb-2 text-muted-foreground/40" />
                  <p className="text-sm text-muted-foreground">No scheduled tasks</p>
                  <p className="text-xs text-muted-foreground/60 mt-1">Click &quot;Add Task&quot; to create one</p>
                </CardContent>
              )}
            </Card>
          </motion.div>
        )}

      </AnimatePresence>

      {/* Delete Job Confirmation */}
      <Dialog open={showDeleteModal} onOpenChange={setShowDeleteModal}>
        <DialogContent className="bg-cyber-panel border-cyber-border">
          <DialogHeader>
            <DialogTitle>Confirm deletion</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete task &quot;{jobToDelete?.name}&quot;?
              This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowDeleteModal(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteJob}
              disabled={deletingJobId !== null}
              leftIcon={deletingJobId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
