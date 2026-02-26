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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  Edit3,
  Eye,
  EyeOff,
  XCircle,
  CheckCircle,
  AlertTriangle,
  Plus,
} from "lucide-react";
import { toast } from "sonner";

// ============================================================================
// TYPES & CONSTANTS
// ============================================================================

const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

const SEVERITY_BADGE_CLASS: Record<string, string> = {
  CRITICAL: "border-red-600/60 text-red-500 bg-red-500/10",
  HIGH:     "border-orange-500/60 text-orange-400 bg-orange-500/10",
  MEDIUM:   "border-yellow-500/60 text-yellow-400 bg-yellow-500/10",
  LOW:      "border-green-500/60 text-green-400 bg-green-500/10",
};

const CHANNEL_META: Record<string, { label: string; icon: React.ElementType; color: string; description: string }> = {
  smtp:    { label: "SMTP (Email)",       icon: Mail,         color: "#3b82f6", description: "Send reports via email" },
  slack:   { label: "Slack",             icon: MessageSquare, color: "#a855f7", description: "Notifications via Slack webhook" },
  teams:   { label: "Microsoft Teams",  icon: MessageSquare, color: "#0ea5e9", description: "Notifications via Teams webhook" },
  webhook: { label: "Webhook",           icon: Globe,         color: "#22c55e", description: "Generic POST/PUT to any URL" },
};

// Fields with secret flag
const MODAL_FIELDS: Record<string, { name: string; label: string; placeholder: string; secret?: boolean; fullWidth?: boolean }[]> = {
  smtp: [
    { name: "host",         label: "SMTP Host",                    placeholder: "smtp.gmail.com" },
    { name: "port",         label: "Port",                         placeholder: "587" },
    { name: "username",     label: "Username",                     placeholder: "user@example.com" },
    { name: "password",     label: "Password",                     placeholder: "••••••••",                secret: true },
    { name: "from_address", label: "From Address",                 placeholder: "alerts@yourcompany.com" },
    { name: "from_name",    label: "From Name",                    placeholder: "Poirot DSPM" },
    { name: "to_addresses", label: "Recipients (comma-separated)", placeholder: "admin@example.com, sec@example.com", fullWidth: true },
  ],
  slack: [
    { name: "webhook_url", label: "Webhook URL", placeholder: "https://hooks.slack.com/services/...", fullWidth: true },
  ],
  teams: [
    { name: "webhook_url", label: "Webhook URL", placeholder: "https://outlook.office.com/webhook/...", fullWidth: true },
  ],
  webhook: [
    { name: "url",    label: "URL",         placeholder: "https://api.example.com/alerts", fullWidth: true },
    { name: "method", label: "HTTP Method", placeholder: "POST" },
  ],
};

const THEHIVE_FIELDS = [
  { name: "url",     label: "TheHive URL", placeholder: "http://thehive:9000",  secret: false },
  { name: "api_key", label: "API Key",     placeholder: "Your TheHive API key", secret: true  },
];

const INTERVAL_OPTIONS = [
  { value: "1",   label: "Every 1 hour" },
  { value: "6",   label: "Every 6 hours" },
  { value: "12",  label: "Every 12 hours" },
  { value: "24",  label: "Every 24 hours (daily)" },
  { value: "168", label: "Every 168 hours (weekly)" },
];

function getDefaultChannel(name: string): NotificationChannel {
  const base: NotificationChannel = { enabled: false, severity_filter: ["CRITICAL", "HIGH", "MEDIUM"] };
  if (name === "thehive") return { ...base, url: "http://thehive:9000", api_key: "", create_cases: true, severity_filter: ["CRITICAL", "HIGH"] };
  if (name === "smtp")    return { ...base, host: "", port: 587, use_tls: true, username: "", password: "", from_address: "", from_name: "", to_addresses: "", severity_filter: ["CRITICAL", "HIGH"] };
  if (name === "slack" || name === "teams") return { ...base, webhook_url: "" };
  return { ...base, url: "", method: "POST", headers: { "Content-Type": "application/json" }, severity_filter: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] };
}

// ============================================================================
// BEE ICON (TheHive)
// ============================================================================

const BeeIcon = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <svg className={className} style={style} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2a4 4 0 0 0-4 4c0 2.5 2 4 4 5 2-1 4-2.5 4-5a4 4 0 0 0-4-4z" />
    <path d="M8 10c-2 0-4 2-4 4s2 4 4 4" />
    <path d="M16 10c2 0 4 2 4 4s-2 4-4 4" />
    <path d="M8 14h8" /><path d="M8 17h8" />
    <path d="M6 8l-2 3" /><path d="M18 8l2 3" />
  </svg>
);

// ============================================================================
// SMALL UTILITIES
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
  const colorMap: Record<string, string> = {
    connected: "#22c55e", healthy: "#22c55e",
    warning: "#eab308",
    error: "#ef4444",
    not_configured: "#6b7280",
  };
  const color = colorMap[status] ?? colorMap.not_configured;
  const pulse = status === "connected" || status === "healthy";
  return (
    <span className="relative flex h-2 w-2 flex-shrink-0">
      {pulse && <span className="absolute inline-flex h-full w-full rounded-full animate-ping opacity-75" style={{ backgroundColor: color }} />}
      <span className="relative inline-flex h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
    </span>
  );
}

function StatusLabel({ status }: { status: string }) {
  const map: Record<string, { label: string; color: string }> = {
    connected:      { label: "Connected",     color: "#22c55e" },
    error:          { label: "Error",          color: "#ef4444" },
    not_configured: { label: "Not configured", color: "#6b7280" },
  };
  const cfg = map[status] ?? map.not_configured;
  return (
    <div className="flex items-center gap-1.5">
      <StatusDot status={status} />
      <span className="text-xs" style={{ color: cfg.color }}>{cfg.label}</span>
    </div>
  );
}

// ============================================================================
// CONFIG MODAL
// ============================================================================

function ConfigModal({
  channelKey,
  initialChannel,
  isOpen,
  onClose,
  onSaved,
}: {
  channelKey: string;
  initialChannel: NotificationChannel;
  isOpen: boolean;
  onClose: () => void;
  onSaved: (key: string, updated: NotificationChannel) => void;
}) {
  const [draft, setDraft] = useState<NotificationChannel>(initialChannel);
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  // Reset draft whenever the modal opens
  useEffect(() => {
    if (isOpen) {
      setDraft(initialChannel);
      setShowSecrets({});
    }
  }, [isOpen, channelKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null;

  const meta   = CHANNEL_META[channelKey] ?? { label: channelKey, icon: Globe, color: "#6b7280", description: "" };
  const fields = MODAL_FIELDS[channelKey] ?? [];
  const Icon   = meta.icon;

  const updateDraftField = (field: string, value: unknown) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
  };

  const toggleSeverity = (sev: string) => {
    const current = draft.severity_filter ?? [];
    const next = current.includes(sev) ? current.filter((s) => s !== sev) : [...current, sev];
    setDraft((prev) => ({ ...prev, severity_filter: next }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const result = await updateNotificationChannel(channelKey, draft);
      toast.success(`"${meta.label}" saved`);
      if (result?.restart_required) toast.message("Restart required", { description: "Restart containers to apply changes." });
      onSaved(channelKey, draft);
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Error saving");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const result = await testNotificationChannel(channelKey, draft);
      if (result.status === "sent") {
        toast.success(`Test sent via "${meta.label}"`);
      } else {
        toast.error(`Error: ${result.error || "Connection failed"}`);
      }
    } catch (err: any) {
      toast.error(err.message || "Connection error");
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.15 }}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-cyber-panel border border-cyber-border rounded-xl shadow-2xl"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 border-b border-cyber-border sticky top-0 bg-cyber-panel z-10">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl" style={{ backgroundColor: `${meta.color}20` }}>
              <Icon className="h-5 w-5" style={{ color: meta.color }} />
            </div>
            <div>
              <h2 className="font-bold">Configure {meta.label}</h2>
              <p className="text-xs text-muted-foreground">{meta.description}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-cyber-dark transition-colors">
            <XCircle className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Enabled row + Test */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-cyber-dark border border-cyber-border">
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">Status:</span>
              <StatusLabel status={draft.enabled ? "connected" : "not_configured"} />
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={handleTest}
                disabled={testing || !draft.enabled}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-cyber-cyan hover:bg-cyber-cyan/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Test
              </button>
              <Toggle enabled={draft.enabled} onChange={() => updateDraftField("enabled", !draft.enabled)} />
            </div>
          </div>

          {/* Config fields */}
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">Configuration</p>
            <div className="grid grid-cols-2 gap-3">
              {fields.map((field) => (
                <div key={field.name} className={field.fullWidth ? "col-span-2" : ""}>
                  <label className="text-xs text-muted-foreground block mb-1">{field.label}</label>
                  <div className="relative">
                    <input
                      type={field.secret && !showSecrets[field.name] ? "password" : "text"}
                      value={(draft as any)[field.name] ?? ""}
                      onChange={(e) => updateDraftField(field.name, e.target.value)}
                      placeholder={field.placeholder}
                      className="w-full px-3 py-2 pr-9 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50 transition-colors placeholder:text-muted-foreground/50"
                    />
                    {field.secret && (
                      <button
                        type="button"
                        onClick={() => setShowSecrets((prev) => ({ ...prev, [field.name]: !prev[field.name] }))}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {showSecrets[field.name] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Severity filter */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Severity filter</p>
            <div className="flex flex-wrap gap-2">
              {SEVERITIES.map((sev) => {
                const active = draft.severity_filter?.includes(sev) ?? false;
                return (
                  <button
                    key={sev}
                    onClick={() => toggleSeverity(sev)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium border transition-all ${
                      active ? SEVERITY_BADGE_CLASS[sev] : "border-cyber-border text-muted-foreground hover:border-cyber-border/80"
                    }`}
                  >
                    {sev}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex justify-end gap-2 p-5 border-t border-cyber-border sticky bottom-0 bg-cyber-panel">
          <Button size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            size="sm"
            onClick={handleSave}
            disabled={saving}
            leftIcon={saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          >
            Save
          </Button>
        </div>
      </motion.div>
    </div>
  );
}

// ============================================================================
// NOTIFICATION CARD (compact)
// ============================================================================

function getConfigPreview(channelKey: string, ch: NotificationChannel): string {
  const c = ch as any;
  if (channelKey === "smtp")    return c.host ? `${c.host}:${c.port || 587}` : "";
  if (channelKey === "slack" || channelKey === "teams") return c.webhook_url ? c.webhook_url.replace("https://", "").slice(0, 36) + "…" : "";
  if (channelKey === "webhook") return c.url ? c.url.replace("https://", "").slice(0, 36) + "…" : "";
  return "";
}

function NotificationCard({
  channelKey,
  channel,
  onToggle,
  onConfigure,
}: {
  channelKey: string;
  channel: NotificationChannel;
  onToggle: () => void;
  onConfigure: () => void;
}) {
  const meta    = CHANNEL_META[channelKey] ?? { label: channelKey, icon: Globe, color: "#6b7280" };
  const Icon    = meta.icon;
  const preview = getConfigPreview(channelKey, channel);
  const statusColor =
    channel.enabled && preview ? "#22c55e" :
    channel.enabled            ? "#eab308" :
                                 "#6b7280";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`relative rounded-xl border bg-cyber-dark overflow-hidden transition-all hover:border-cyber-cyan/20 ${
        channel.enabled ? "border-cyber-border" : "border-cyber-border/50"
      }`}
    >
      {/* Left status bar */}
      <div className="absolute left-0 top-0 bottom-0 w-1 rounded-l-xl" style={{ backgroundColor: statusColor }} />

      <div className="pl-5 pr-4 py-4">
        {/* Header row */}
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg" style={{ backgroundColor: `${meta.color}15` }}>
              <Icon className="h-4 w-4" style={{ color: meta.color }} />
            </div>
            <div>
              <h3 className="font-medium text-sm leading-tight">{meta.label}</h3>
              <StatusLabel status={channel.enabled && preview ? "connected" : channel.enabled ? "warning" : "not_configured"} />
            </div>
          </div>
          <Toggle enabled={channel.enabled} onChange={onToggle} />
        </div>

        {/* Config preview */}
        {preview && (
          <p className="text-xs font-mono text-cyber-cyan/70 truncate mb-3 px-1">{preview}</p>
        )}

        {/* Severity chips */}
        {(channel.severity_filter?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-1 mb-3">
            {channel.severity_filter!.map((sev) => (
              <span key={sev} className={`px-1.5 py-0.5 rounded text-[10px] border ${SEVERITY_BADGE_CLASS[sev]}`}>
                {sev}
              </span>
            ))}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-between pt-2 border-t border-cyber-border">
          <Button
            variant="secondary"
            size="sm"
            onClick={onConfigure}
            leftIcon={<Edit3 className="h-3 w-3" />}
            className="text-xs h-7"
          >
            Configure
          </Button>
        </div>
      </div>
    </motion.div>
  );
}

// ============================================================================
// SCHEDULER JOB CARD
// ============================================================================

function JobCard({ job, onDelete, deletingId }: { job: SchedulerJob; onDelete: (job: SchedulerJob) => void; deletingId: string | null }) {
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
            {job.next_run && <><span>·</span><span>Next: {new Date(job.next_run).toLocaleString()}</span></>}
          </div>
        </div>
      </div>
      <Button variant="ghost" size="sm" onClick={() => onDelete(job)} disabled={deletingId === job.id} className="text-red-400 hover:text-red-300 hover:bg-red-500/10">
        {deletingId === job.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
      </Button>
    </motion.div>
  );
}

// ============================================================================
// MAIN PAGE
// ============================================================================

type Tab = "integrations" | "notifications" | "automations";
const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: "integrations",  label: "Integrations",  icon: Plug },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "automations",   label: "Automations",   icon: Cpu  },
];

export default function SettingsPage() {
  const { data, loading }                           = useNotifications();
  const { data: ollamaData, loading: ollamaLoading } = useOllamaConfig();

  const hasLoaded = useRef(false);
  const [localChannels, setLocalChannels] = useState<Record<string, NotificationChannel>>({});
  const [savingIntegration, setSavingIntegration] = useState<string | null>(null);
  const [testingIntegration, setTestingIntegration] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("integrations");

  // Config modal state
  const [modalKey, setModalKey]     = useState<string | null>(null);
  const [modalOpen, setModalOpen]   = useState(false);

  // Ollama
  const [ollamaConfig, setOllamaConfig]   = useState<OllamaConfig>({ enabled: false, url: "http://ollama:11434", model: "llama3.2:3b" });
  const [ollamaModels, setOllamaModels]   = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [savingOllama, setSavingOllama]   = useState(false);

  // Scheduler
  const { data: jobsData, loading: jobsLoading, refetch: refetchJobs } = useSchedulerJobs();
  const [showNewJobForm, setShowNewJobForm] = useState(false);
  const [newJobName, setNewJobName]         = useState("");
  const [newJobType, setNewJobType]         = useState<"interval" | "cron">("interval");
  const [newJobInterval, setNewJobInterval] = useState("24");
  const [newJobCronDay, setNewJobCronDay]   = useState("1");
  const [newJobCronHour, setNewJobCronHour] = useState("9");
  const [newJobSources, setNewJobSources]   = useState<string[]>([]);
  const [savingJob, setSavingJob]           = useState(false);
  const [deletingJobId, setDeletingJobId]   = useState<string | null>(null);
  const [jobToDelete, setJobToDelete]       = useState<SchedulerJob | null>(null);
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
      setOllamaConfig({ enabled: ollamaData.enabled ?? false, url: ollamaData.url || "http://ollama:11434", model: ollamaData.model || "llama3.2:3b" });
    }
  }, [ollamaData]);

  // ── Integrations handlers ──────────────────────────────────────────────────

  const updateIntegrationField = (channel: string, field: string, value: unknown) => {
    setLocalChannels((prev) => ({ ...prev, [channel]: { ...prev[channel], [field]: value } }));
  };

  const toggleIntegrationSeverity = (channel: string, sev: string) => {
    setLocalChannels((prev) => {
      const current = prev[channel]?.severity_filter ?? [];
      const next = current.includes(sev) ? current.filter((s) => s !== sev) : [...current, sev];
      return { ...prev, [channel]: { ...prev[channel], severity_filter: next } };
    });
  };

  const handleSaveIntegration = async (channel: string) => {
    setSavingIntegration(channel);
    try {
      const result = await updateNotificationChannel(channel, localChannels[channel]);
      toast.success(`"${channel === "thehive" ? "TheHive" : "Ollama"}" saved`);
      if (result?.restart_required) toast.message("Restart required", { description: "Restart containers to apply changes." });
    } catch (err: any) {
      toast.error(err.message || "Error saving");
    } finally {
      setSavingIntegration(null);
    }
  };

  const handleTestIntegration = async (channel: string) => {
    setTestingIntegration(channel);
    try {
      const result = await testNotificationChannel(channel, localChannels[channel]);
      if (result.status === "sent") toast.success(`Connected to TheHive`);
      else toast.error(`Error: ${result.error || "Connection failed"}`);
    } catch (err: any) {
      toast.error(err.message || "Connection error");
    } finally {
      setTestingIntegration(null);
    }
  };

  // ── Notification channel modal handlers ───────────────────────────────────

  const openModal = (key: string) => { setModalKey(key); setModalOpen(true); };
  const closeModal = () => { setModalOpen(false); setModalKey(null); };

  const handleModalSaved = (key: string, updated: NotificationChannel) => {
    setLocalChannels((prev) => ({ ...prev, [key]: updated }));
  };

  const handleToggleNotification = async (key: string) => {
    const updated = { ...localChannels[key], enabled: !localChannels[key]?.enabled };
    setLocalChannels((prev) => ({ ...prev, [key]: updated }));
    try {
      await updateNotificationChannel(key, updated);
    } catch {
      // revert on error
      setLocalChannels((prev) => ({ ...prev, [key]: localChannels[key] }));
      toast.error("Failed to toggle channel");
    }
  };

  // ── Ollama handlers ────────────────────────────────────────────────────────

  const handleLoadModels = async () => {
    setLoadingModels(true);
    try {
      const result = await fetchOllamaModels(ollamaConfig.url);
      setOllamaModels(result.models || []);
      if (result.models?.length > 0) toast.success(`${result.models.length} models found`);
      else toast.warning("No models found on the server");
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
      if (result?.restart_required) toast.message("Restart required", { description: "Restart containers to apply changes." });
    } catch (err: any) {
      toast.error(err.message || "Error saving");
    } finally {
      setSavingOllama(false);
    }
  };

  // ── Scheduler handlers ─────────────────────────────────────────────────────

  const handleCreateJob = async () => {
    if (!newJobName.trim()) { toast.error("Name is required"); return; }
    setSavingJob(true);
    try {
      const job: any = { name: newJobName, schedule_type: newJobType, sources: newJobSources, enabled: true };
      if (newJobType === "interval") job.interval_hours = Number(newJobInterval);
      else job.cron_expression = `0 ${newJobCronHour} * * ${newJobCronDay}`;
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

  // ── Skeleton ───────────────────────────────────────────────────────────────

  if ((loading || ollamaLoading || jobsLoading) && !hasLoaded.current) {
    return (
      <div className="space-y-6 max-w-[900px] mx-auto">
        <Skeleton className="h-10 w-72 rounded-xl" />
        <Skeleton className="h-10 w-80 rounded-lg" />
        <Skeleton className="h-56 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6 max-w-[900px] mx-auto">
      <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground text-sm mt-1">Configure integrations, notifications, and scheduled tasks</p>
      </motion.div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-cyber-dark border border-cyber-border w-fit">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
              activeTab === tab.id ? "bg-cyber-cyan/20 text-cyber-cyan" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">

        {/* ── INTEGRATIONS ── */}
        {activeTab === "integrations" && (
          <motion.div key="integrations" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-4">

            {/* TheHive */}
            <Card className="border-cyber-border">
              <CardHeader
                icon={<BeeIcon className="h-4 w-4" style={{ color: "#f97316" }} />}
                action={
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{localChannels.thehive?.enabled ? "Enabled" : "Disabled"}</span>
                    <Toggle enabled={localChannels.thehive?.enabled ?? false} onChange={() => updateIntegrationField("thehive", "enabled", !localChannels.thehive?.enabled)} />
                  </div>
                }
              >
                <CardTitle className="text-sm">TheHive</CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-4">
                <p className="text-xs text-muted-foreground -mt-2">SOAR integration — automatic case creation</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {THEHIVE_FIELDS.map((field) => (
                    <div key={field.name} className="space-y-1">
                      <label className="text-xs text-muted-foreground">{field.label}</label>
                      <div className="relative">
                        <Input
                          type={field.secret ? "password" : "text"}
                          placeholder={field.placeholder}
                          value={(localChannels.thehive as any)?.[field.name] ?? ""}
                          onChange={(e) => updateIntegrationField("thehive", field.name, e.target.value)}
                          className="bg-cyber-dark border-cyber-border text-sm h-8"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-muted-foreground">Severity filter</label>
                  <div className="flex flex-wrap gap-2">
                    {SEVERITIES.map((sev) => {
                      const active = localChannels.thehive?.severity_filter?.includes(sev) ?? false;
                      return (
                        <button key={sev} onClick={() => toggleIntegrationSeverity("thehive", sev)}
                          className={`px-2 py-0.5 rounded text-xs border transition-colors ${active ? SEVERITY_BADGE_CLASS[sev] : "border-cyber-border text-muted-foreground"}`}>
                          {sev}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => handleSaveIntegration("thehive")} disabled={savingIntegration === "thehive"}
                    leftIcon={savingIntegration === "thehive" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}>Save</Button>
                  <Button size="sm" variant="secondary" onClick={() => handleTestIntegration("thehive")} disabled={testingIntegration === "thehive" || !localChannels.thehive?.enabled}
                    leftIcon={testingIntegration === "thehive" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}>Connect</Button>
                </div>
              </CardContent>
            </Card>

            {/* Ollama */}
            <Card className="border-cyber-border">
              <CardHeader
                icon={<Bot className="h-4 w-4 text-cyber-cyan" />}
                action={
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{ollamaConfig.enabled ? "Enabled" : "Disabled"}</span>
                    <Toggle enabled={ollamaConfig.enabled} onChange={() => setOllamaConfig((p) => ({ ...p, enabled: !p.enabled }))} />
                  </div>
                }
              >
                <CardTitle className="text-sm">AI (Ollama)</CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-4">
                <p className="text-xs text-muted-foreground -mt-2">Generates professional HTML emails with contextual analysis using AI</p>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Ollama server URL</label>
                  <div className="flex gap-2">
                    <Input type="text" placeholder="http://ollama:11434" value={ollamaConfig.url}
                      onChange={(e) => setOllamaConfig((p) => ({ ...p, url: e.target.value }))}
                      className="flex-1 bg-cyber-dark border-cyber-border text-sm h-8" />
                    <Button size="sm" variant="secondary" onClick={handleLoadModels} disabled={loadingModels}
                      leftIcon={loadingModels ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}>Load Models</Button>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Model</label>
                  {ollamaModels.length > 0 ? (
                    <Select value={ollamaConfig.model} onValueChange={(v) => setOllamaConfig((p) => ({ ...p, model: v }))}>
                      <SelectTrigger className="h-8 bg-cyber-dark border-cyber-border text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>{ollamaModels.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                    </Select>
                  ) : (
                    <Input type="text" placeholder="llama3.2:3b" value={ollamaConfig.model}
                      onChange={(e) => setOllamaConfig((p) => ({ ...p, model: e.target.value }))}
                      className="bg-cyber-dark border-cyber-border text-sm h-8" />
                  )}
                </div>
                <Button size="sm" onClick={handleSaveOllama} disabled={savingOllama}
                  leftIcon={savingOllama ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}>Save</Button>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* ── NOTIFICATIONS ── */}
        {activeTab === "notifications" && (
          <motion.div key="notifications" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(["smtp", "slack", "teams", "webhook"] as const).map((key) => (
                <NotificationCard
                  key={key}
                  channelKey={key}
                  channel={localChannels[key] ?? getDefaultChannel(key)}
                  onToggle={() => handleToggleNotification(key)}
                  onConfigure={() => openModal(key)}
                />
              ))}
            </div>
          </motion.div>
        )}

        {/* ── AUTOMATIONS ── */}
        {activeTab === "automations" && (
          <motion.div key="automations" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-4">
            {jobsData?.jobs && jobsData.jobs.length > 0 && (
              <div className="space-y-2">
                {jobsData.jobs.map((job) => (
                  <JobCard key={job.id} job={job} onDelete={(j) => { setJobToDelete(j); setShowDeleteModal(true); }} deletingId={deletingJobId} />
                ))}
              </div>
            )}

            <Card className="border-cyber-border">
              <CardHeader
                icon={<Clock className="h-4 w-4 text-cyber-cyan" />}
                action={
                  <Button size="sm" variant="secondary" onClick={() => setShowNewJobForm(!showNewJobForm)} leftIcon={<Plus className="h-3.5 w-3.5" />}>
                    {showNewJobForm ? "Cancel" : "Add Task"}
                  </Button>
                }
              >
                <CardTitle className="text-sm">Scheduled Tasks</CardTitle>
              </CardHeader>

              <AnimatePresence>
                {showNewJobForm && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                    <CardContent className="px-4 pb-4 space-y-4 border-t border-cyber-border pt-4">
                      <div className="space-y-1">
                        <label className="text-xs text-muted-foreground">Task Name</label>
                        <Input placeholder="e.g. Daily MySQL scan" value={newJobName} onChange={(e) => setNewJobName(e.target.value)} className="bg-cyber-dark border-cyber-border text-sm h-8" />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs text-muted-foreground">Schedule type</label>
                        <Select value={newJobType} onValueChange={(v) => setNewJobType(v as "interval" | "cron")}>
                          <SelectTrigger className="h-8 bg-cyber-dark border-cyber-border text-sm"><SelectValue /></SelectTrigger>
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
                              <Checkbox id={`newjob-${src}`} checked={newJobSources.includes(src)}
                                onCheckedChange={(checked) => setNewJobSources(checked ? [...newJobSources, src] : newJobSources.filter((s) => s !== src))} />
                              <label htmlFor={`newjob-${src}`} className="text-xs text-muted-foreground cursor-pointer uppercase font-mono">{src}</label>
                            </div>
                          ))}
                        </div>
                        {newJobSources.length === 0 && <p className="text-xs text-muted-foreground/70">No source selected = all sources will be scanned.</p>}
                      </div>
                      {newJobType === "interval" ? (
                        <div className="space-y-1">
                          <label className="text-xs text-muted-foreground">Scan frequency</label>
                          <Select value={newJobInterval} onValueChange={setNewJobInterval}>
                            <SelectTrigger className="h-8 bg-cyber-dark border-cyber-border text-sm"><SelectValue /></SelectTrigger>
                            <SelectContent>{INTERVAL_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                          </Select>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-xs text-muted-foreground">Day of week</label>
                            <Select value={newJobCronDay} onValueChange={setNewJobCronDay}>
                              <SelectTrigger className="h-8 bg-cyber-dark border-cyber-border text-sm"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((d, i) => <SelectItem key={i} value={String(i)}>{d}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs text-muted-foreground">Hour (24h)</label>
                            <Select value={newJobCronHour} onValueChange={setNewJobCronHour}>
                              <SelectTrigger className="h-8 bg-cyber-dark border-cyber-border text-sm"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {Array.from({ length: 24 }, (_, i) => <SelectItem key={i} value={String(i)}>{String(i).padStart(2, "0")}:00</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      )}
                      <Button size="sm" onClick={handleCreateJob} disabled={savingJob}
                        leftIcon={savingJob ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}>Create Task</Button>
                    </CardContent>
                  </motion.div>
                )}
              </AnimatePresence>

              {!showNewJobForm && !jobsData?.jobs?.length && (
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

      {/* ── Config Modal (Notifications) ── */}
      <AnimatePresence>
        {modalOpen && modalKey && localChannels[modalKey] && (
          <ConfigModal
            key={modalKey}
            channelKey={modalKey}
            initialChannel={localChannels[modalKey]}
            isOpen={modalOpen}
            onClose={closeModal}
            onSaved={handleModalSaved}
          />
        )}
      </AnimatePresence>

      {/* ── Delete Job Confirmation ── */}
      <Dialog open={showDeleteModal} onOpenChange={setShowDeleteModal}>
        <DialogContent className="bg-cyber-panel border-cyber-border">
          <DialogHeader>
            <DialogTitle>Confirm deletion</DialogTitle>
            <DialogDescription>Are you sure you want to delete task &quot;{jobToDelete?.name}&quot;? This action cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowDeleteModal(false)}>Cancel</Button>
            <Button variant="destructive" size="sm" onClick={handleDeleteJob} disabled={deletingJobId !== null}
              leftIcon={deletingJobId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
