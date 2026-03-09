"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  useNotifications,
  useNotificationsStatus,
  updateNotificationChannel,
  testNotificationChannel,
  useOllamaConfig,
  updateOllamaConfig,
  fetchOllamaModels,
  useAiStatus,
  updateAiConfig,
  testOpenRouter,
  useSchedulerJobs,
  createSchedulerJob,
  deleteSchedulerJob,
  useKeycloakRealm,
  updateKeycloakRealm,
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
  ChevronDown,
  ChevronUp,
  XCircle,
  CheckCircle,
  AlertTriangle,
  Plus,
  Activity,
  WifiOff,
  MinusCircle,
  AlertCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";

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
  webhook:   { label: "Webhook",           icon: Globe,         color: "#22c55e", description: "Generic POST/PUT to any URL" },
  pagerduty: { label: "PagerDuty",         icon: AlertCircle,   color: "#06b44c", description: "Create PagerDuty incidents for critical findings" },
};

// Fields with secret flag
const CONFIG_FIELDS: Record<string, { name: string; label: string; placeholder: string; secret?: boolean; fullWidth?: boolean; type?: string; options?: { value: string; label: string }[] }[]> = {
  smtp: [
    { name: "host",         label: "SMTP Host",                    placeholder: "smtp.gmail.com" },
    { name: "port",         label: "Port",                         placeholder: "587" },
    { name: "username",     label: "Username",                     placeholder: "user@example.com" },
    { name: "password",     label: "Password",                     placeholder: "••••••••",                secret: true },
    { name: "from_address", label: "From Address",                 placeholder: "alerts@yourcompany.com" },
    { name: "from_name",    label: "From Name",                    placeholder: "Poirot DSPM" },
    { name: "to_addresses", label: "Recipients (comma-separated)", placeholder: "admin@example.com, sec@example.com", fullWidth: true },
    { name: "email_theme",  label: "Email Theme",                  placeholder: "", fullWidth: true, type: "select", options: [
      { value: "light", label: "☀️ Light Theme" },
      { value: "dark_cyber", label: "🌙 Dark Cyber Theme" },
    ]},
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
  pagerduty: [
    { name: "routing_key", label: "Routing Key (Integration Key)", placeholder: "Your PagerDuty Events API v2 routing key", fullWidth: true, secret: true },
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
  if (name === "smtp")    return { ...base, host: "", port: 587, use_tls: true, username: "", password: "", from_address: "", from_name: "", to_addresses: "", severity_filter: ["CRITICAL", "HIGH"], email_theme: "dark_cyber" };
  if (name === "slack" || name === "teams") return { ...base, webhook_url: "" };
  if (name === "pagerduty") return { ...base, routing_key: "", severity_filter: ["CRITICAL"] };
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
// UTILITIES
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

function StatusBadge({ status, message }: { status: string; message?: string }) {
  const configs: Record<string, { icon: React.ReactNode; className: string; label: string; glow?: boolean }> = {
    connected: {
      icon: <CheckCircle className="h-3.5 w-3.5" />,
      className: "text-green-400 border-green-500/30 bg-green-500/10 uppercase font-bold tracking-wider",
      label: "CONNECTED",
      glow: true,
    },
    disabled: {
      icon: <MinusCircle className="h-3.5 w-3.5" />,
      className: "text-muted-foreground border-cyber-border uppercase font-bold tracking-wider",
      label: "DISABLED",
    },
    not_configured: {
      icon: <AlertCircle className="h-3.5 w-3.5" />,
      className: "text-amber-400 border-amber-500/30 bg-amber-500/10 uppercase font-bold tracking-wider",
      label: "NOT CONFIGURED",
    },
    unreachable: {
      icon: <WifiOff className="h-3.5 w-3.5" />,
      className: "text-red-400 border-red-500/30 bg-red-500/10 uppercase font-bold tracking-wider",
      label: "UNREACHABLE",
    },
    error: {
      icon: <XCircle className="h-3.5 w-3.5" />,
      className: "text-red-400 border-red-500/30 bg-red-500/10 uppercase font-bold tracking-wider",
      label: message ? `ERROR: ${message}` : "ERROR",
    },
    warning: {
      icon: <AlertTriangle className="h-3.5 w-3.5" />,
      className: "text-amber-400 border-amber-500/30 bg-amber-500/10 uppercase font-bold tracking-wider",
      label: "WARNING",
    },
  };

  const config = configs[status] ?? {
    icon: <Activity className="h-3.5 w-3.5" />,
    className: "text-muted-foreground border-cyber-border uppercase font-bold tracking-wider",
    label: status.toUpperCase(),
  };

  return (
    <Badge
      variant="outline"
      className={cn("gap-1.5 text-xs transition-all", config.className,
        config.glow && "shadow-[0_0_8px_rgba(34,197,94,0.2)]"
      )}
    >
      {config.icon}
      {config.label}
    </Badge>
  );
}

function getConfigPreview(channelKey: string, ch: NotificationChannel): string {
  const c = ch as any;
  if (channelKey === "smtp")    return c.host ? `${c.host}:${c.port || 587}` : "";
  if (channelKey === "slack" || channelKey === "teams") return c.webhook_url ? c.webhook_url.replace("https://", "").slice(0, 36) + "…" : "";
  if (channelKey === "webhook") return c.url ? c.url.replace("https://", "").slice(0, 36) + "…" : "";
  return "";
}

// ============================================================================
// EXPANDABLE NOTIFICATION CARD
// ============================================================================

function NotificationCard({
  channelKey,
  channel,
  statusInfo,
  onToggle,
  onSave,
  onTest,
  saving,
  testing,
}: {
  channelKey: string;
  channel: NotificationChannel;
  statusInfo?: { status: string; enabled: boolean; message?: string };
  onToggle: () => void;
  onSave: (key: string, data: NotificationChannel) => void;
  onTest: (key: string, data: NotificationChannel) => void;
  saving: boolean;
  testing: boolean;
}) {
  const meta = CHANNEL_META[channelKey] ?? { label: channelKey, icon: Globe, color: "#6b7280", description: "" };
  const Icon = meta.icon;
  const fields = CONFIG_FIELDS[channelKey] ?? [];
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<NotificationChannel>(channel);
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  
  // Sync draft when channel changes externally
  useEffect(() => { setDraft(channel); }, [channel]);

  const preview = getConfigPreview(channelKey, channel);
  const statusColor = channel.enabled && preview ? "#22c55e" : channel.enabled ? "#eab308" : "#6b7280";

  const updateField = (field: string, value: unknown) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
  };

  const toggleSeverity = (sev: string) => {
    const current = draft.severity_filter ?? [];
    const next = current.includes(sev) ? current.filter((s) => s !== sev) : [...current, sev];
    setDraft((prev) => ({ ...prev, severity_filter: next }));
  };

  const handleSave = () => {
    onSave(channelKey, draft);
    setExpanded(false);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`relative rounded-xl border bg-cyber-dark overflow-hidden transition-all ${
        expanded ? "border-cyber-cyan/40 shadow-[0_0_20px_rgba(0,240,255,0.1)]" : "border-cyber-border hover:border-cyber-cyan/20"
      }`}
    >
      {/* Left status bar */}
      <div className="absolute left-0 top-0 bottom-0 w-1" style={{ backgroundColor: statusColor }} />

      {/* Header - Always visible */}
      <div className="pl-5 pr-4 py-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg" style={{ backgroundColor: `${meta.color}15` }}>
              <Icon className="h-5 w-5" style={{ color: meta.color }} />
            </div>
            <div>
              <h3 className="font-semibold text-sm">{meta.label}</h3>
              <p className="text-xs text-muted-foreground">{meta.description}</p>
            </div>
          </div>
          <Toggle enabled={channel.enabled} onChange={onToggle} />
        </div>

        {/* Config preview */}
        {preview && !expanded && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-2 text-xs font-mono text-cyber-cyan/70 truncate">
            {preview}
          </motion.p>
        )}

        {/* Severity badges (compact) */}
        {!expanded && (channel.severity_filter?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {channel.severity_filter!.map((sev) => (
              <span key={sev} className={`px-1.5 py-0.5 rounded text-[10px] border ${SEVERITY_BADGE_CLASS[sev]}`}>
                {sev}
              </span>
            ))}
          </div>
        )}

        {/* Expand/Collapse button */}
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-cyber-border">
          <StatusBadge
            status={statusInfo?.status || (channel.enabled && preview ? "connected" : channel.enabled ? "warning" : "not_configured")}
            message={statusInfo?.message}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExpanded(!expanded)}
            className="h-7 text-xs"
            leftIcon={expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          >
            {expanded ? "Collapse" : "Configure"}
          </Button>
        </div>
      </div>

      {/* Expandable Config Section */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden border-t border-cyber-border"
          >
            <div className="p-5 space-y-5 bg-cyber-panel/50">
              {/* Config fields */}
              <div className="space-y-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Configuration</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {fields.map((field) => (
                    <div key={field.name} className={field.fullWidth ? "sm:col-span-2" : ""}>
                      <label className="text-xs text-muted-foreground block mb-1.5">{field.label}</label>
                      <div className="relative">
                        {field.type === "select" && field.options ? (
                          <select
                            value={(draft as any)[field.name] ?? "dark_cyber"}
                            onChange={(e) => updateField(field.name, e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50 transition-colors"
                          >
                            {field.options.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        ) : (
                          <>
                            <input
                              type={field.secret && !showSecrets[field.name] ? "password" : "text"}
                              value={(draft as any)[field.name] ?? ""}
                              onChange={(e) => updateField(field.name, e.target.value)}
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
                          </>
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
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                          active ? SEVERITY_BADGE_CLASS[sev] : "border-cyber-border text-muted-foreground hover:border-cyber-border/80"
                        }`}
                      >
                        {sev}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Min confidence filter */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Min confidence <span className="text-cyber-cyan">{(draft.min_confidence ?? 0).toFixed(2)}</span>
                </p>
                <p className="text-[10px] text-muted-foreground/60">Only notify for findings above this confidence level</p>
                <input type="range" min="0" max="1" step="0.05"
                  value={draft.min_confidence ?? 0}
                  onChange={(e) => setDraft((prev) => ({ ...prev, min_confidence: parseFloat(e.target.value) }))}
                  className="w-full h-1.5 accent-cyber-cyan" />
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between pt-3 border-t border-cyber-border">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onTest(channelKey, draft)}
                  disabled={testing || !channel.enabled}
                  leftIcon={testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                >
                  Test
                </Button>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setExpanded(false)}>Cancel</Button>
                  <Button
                    size="sm"
                    onClick={handleSave}
                    disabled={saving}
                    leftIcon={saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  >
                    Save
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ============================================================================
// EXPANDABLE INTEGRATION CARD (TheHive & Ollama)
// ============================================================================

function IntegrationCard({
  title,
  icon: Icon,
  iconColor,
  description,
  enabled,
  statusInfo,
  onToggle,
  children,
}: {
  title: string;
  icon: React.ElementType;
  iconColor: string;
  description: string;
  enabled: boolean;
  statusInfo?: { status: string; enabled: boolean; message?: string };
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  
  // Determine status color for the left bar
  const getStatusColor = () => {
    if (!enabled) return "#6b7280";
    if (!statusInfo) return "#22c55e";
    switch (statusInfo.status) {
      case "connected": return "#22c55e";
      case "disabled": return "#6b7280";
      case "not_configured": return "#f59e0b";
      case "error":
      case "unreachable":
      case "unauthorized": return "#ef4444";
      default: return "#f59e0b";
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`relative rounded-xl border bg-cyber-dark overflow-hidden transition-all ${
        expanded ? "border-cyber-cyan/40 shadow-[0_0_20px_rgba(0,240,255,0.1)]" : "border-cyber-border hover:border-cyber-cyan/20"
      }`}
    >
      {/* Left status bar */}
      <div 
        className="absolute left-0 top-0 bottom-0 w-1" 
        style={{ backgroundColor: getStatusColor() }} 
      />

      {/* Header */}
      <div className="pl-5 pr-4 py-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg" style={{ backgroundColor: `${iconColor}15` }}>
              <Icon className="h-5 w-5" style={{ color: iconColor }} />
            </div>
            <div>
              <h3 className="font-semibold text-sm">{title}</h3>
              <p className="text-xs text-muted-foreground">{description}</p>
            </div>
          </div>
          <Toggle enabled={enabled} onChange={onToggle} />
        </div>

        {/* Expand/Collapse button */}
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-cyber-border">
          <StatusBadge
            status={statusInfo?.status || (enabled ? "connected" : "not_configured")}
            message={statusInfo?.message}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExpanded(!expanded)}
            className="h-7 text-xs"
            leftIcon={expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          >
            {expanded ? "Collapse" : "Configure"}
          </Button>
        </div>
      </div>

      {/* Expandable Content */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden border-t border-cyber-border"
          >
            <div className="p-5 space-y-5 bg-cyber-panel/50">
              {children}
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

type Tab = "integrations" | "notifications" | "automations" | "security";
const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: "integrations",  label: "Integrations",  icon: Plug },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "automations",   label: "Automations",   icon: Cpu  },
  { id: "security",      label: "Security",      icon: Shield },
];

export default function SettingsPage() {
  const { isAdmin } = useAuth();
  const { data, loading }                           = useNotifications();
  const { data: statusData, refetch: refetchStatus } = useNotificationsStatus();
  const { data: ollamaData, loading: ollamaLoading } = useOllamaConfig();

  const hasLoaded = useRef(false);
  const [localChannels, setLocalChannels] = useState<Record<string, NotificationChannel>>({});
  const [savingChannel, setSavingChannel] = useState<string | null>(null);
  const [testingChannel, setTestingChannel] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("integrations");

  // Security (Keycloak realm)
  const { data: realmData, loading: realmLoading, refetch: refetchRealm } = useKeycloakRealm();
  const [sslMode, setSslMode]     = useState("none");
  const [savingSSL, setSavingSSL] = useState(false);

  // Ollama
  const [ollamaConfig, setOllamaConfig]   = useState<OllamaConfig>({ enabled: false, url: "http://ollama:11434", model: "phi4-mini", ai_confidence_threshold: 0.65 });
  const [ollamaModels, setOllamaModels]   = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [savingOllama, setSavingOllama]   = useState(false);
  const [ollamaStatus, setOllamaStatus]   = useState<{ status: string; enabled: boolean; message?: string } | undefined>(undefined);
  const ollamaTestedRef = useRef(false);

  // AI Provider (Ollama / OpenRouter)
  const { data: aiStatusData, refetch: refetchAiStatus } = useAiStatus();
  const [aiProvider, setAiProvider]           = useState<"ollama" | "openrouter">("ollama");
  const [openrouterKey, setOpenrouterKey]     = useState("");
  const [openrouterModel, setOpenrouterModel] = useState("openrouter/auto");
  const [savingAiConfig, setSavingAiConfig]   = useState(false);
  const [testingOpenRouter, setTestingOpenRouter] = useState(false);
  const [openrouterStatus, setOpenrouterStatus] = useState<{ status: string; message?: string } | undefined>(undefined);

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
      for (const name of ["thehive", "smtp", "slack", "teams", "webhook", "pagerduty"]) {
        merged[name] = { ...getDefaultChannel(name), ...data.channels[name] };
      }
      setLocalChannels(merged);
    }
  }, [data]);

  useEffect(() => {
    if (ollamaData) {
      setOllamaConfig({ enabled: ollamaData.enabled ?? false, url: ollamaData.url || "http://ollama:11434", model: ollamaData.model || "phi4-mini", ai_confidence_threshold: ollamaData.ai_confidence_threshold ?? 0.65 });
    }
  }, [ollamaData]);

  useEffect(() => {
    if (aiStatusData) {
      setAiProvider(aiStatusData.provider === "openrouter" ? "openrouter" : "ollama");
      if (aiStatusData.provider === "openrouter" && aiStatusData.status === "connected") {
        setOpenrouterStatus({ status: "connected", message: "Connected" });
      }
    }
  }, [aiStatusData]);

  useEffect(() => {
    if (realmData) setSslMode(realmData.ssl_required || "none");
  }, [realmData]);

  // ── Notifications handlers ─────────────────────────────────────────────────
  const handleToggleNotification = async (key: string) => {
    const updated = { ...localChannels[key], enabled: !localChannels[key]?.enabled };
    setLocalChannels((prev) => ({ ...prev, [key]: updated }));
    try {
      await updateNotificationChannel(key, updated);
      refetchStatus();
    } catch {
      setLocalChannels((prev) => ({ ...prev, [key]: localChannels[key] }));
      toast.error("Failed to toggle channel");
    }
  };

  const handleSaveNotification = async (key: string, data: NotificationChannel) => {
    setSavingChannel(key);
    try {
      const result = await updateNotificationChannel(key, data);
      toast.success(`"${CHANNEL_META[key]?.label || key}" saved`);
      if (result?.restart_required) toast.message("Restart required", { description: "Restart containers to apply changes." });
      setLocalChannels((prev) => ({ ...prev, [key]: data }));
      refetchStatus();
    } catch (err: any) {
      toast.error(err.message || "Error saving");
    } finally {
      setSavingChannel(null);
    }
  };

  const handleTestNotification = async (key: string, data: NotificationChannel) => {
    setTestingChannel(key);
    try {
      const result = await testNotificationChannel(key, data);
      if (result.status === "sent") toast.success(`Test sent via "${CHANNEL_META[key]?.label || key}"`);
      else toast.error(`Error: ${result.error || "Connection failed"}`);
    } catch (err: any) {
      toast.error(err.message || "Connection error");
    } finally {
      setTestingChannel(null);
    }
  };

  // ── TheHive handler ────────────────────────────────────────────────────────
  const updateTheHiveField = (field: string, value: unknown) => {
    setLocalChannels((prev) => ({ ...prev, thehive: { ...prev.thehive, [field]: value } }));
  };

  const toggleTheHiveSeverity = (sev: string) => {
    setLocalChannels((prev) => {
      const current = prev.thehive?.severity_filter ?? [];
      const next = current.includes(sev) ? current.filter((s) => s !== sev) : [...current, sev];
      return { ...prev, thehive: { ...prev.thehive, severity_filter: next } };
    });
  };

  const handleSaveTheHive = async () => {
    setSavingChannel("thehive");
    try {
      const result = await updateNotificationChannel("thehive", localChannels.thehive);
      toast.success("TheHive configuration saved");
      if (result?.restart_required) toast.message("Restart required");
      refetchStatus();
    } catch (err: any) {
      toast.error(err.message || "Error saving");
    } finally {
      setSavingChannel(null);
    }
  };

  const handleTestTheHive = async () => {
    setTestingChannel("thehive");
    try {
      const result = await testNotificationChannel("thehive", localChannels.thehive);
      if (result.status === "sent") toast.success("Connected to TheHive");
      else toast.error(`Error: ${result.error || "Connection failed"}`);
    } catch (err: any) {
      toast.error(err.message || "Connection error");
    } finally {
      setTestingChannel(null);
    }
  };

  // ── Ollama handlers ────────────────────────────────────────────────────────
  const handleLoadModels = async () => {
    setLoadingModels(true);
    try {
      const result = await fetchOllamaModels(ollamaConfig.url || undefined);
      setOllamaModels(result.models || []);
      if (result.models?.length > 0) {
        toast.success(`${result.models.length} models found`);
        setOllamaStatus({ status: "connected", enabled: true, message: `${result.models.length} models available` });
        ollamaTestedRef.current = true;
      } else {
        toast.warning("No models found on the server");
        setOllamaStatus({ status: "warning", enabled: true, message: "Connected but no models found" });
      }
    } catch (err: any) {
      const msg = err?.message || "Unknown error";
      if (msg.includes("401") || msg.includes("403")) {
        toast.error("Permission denied — admin role required for Ollama");
      } else {
        toast.error("Could not connect to Ollama");
      }
      setOllamaModels([]);
      setOllamaStatus({ status: "error", enabled: true, message: msg.includes("401") || msg.includes("403") ? "Auth error" : "Connection failed" });
    } finally {
      setLoadingModels(false);
    }
  };

  const handleSaveOllama = async () => {
    setSavingOllama(true);
    try {
      const result = await updateOllamaConfig(ollamaConfig);
      toast.success("Ollama configuration saved");
      if (result?.restart_required) toast.message("Restart required");
    } catch (err: any) {
      toast.error(err.message || "Error saving");
    } finally {
      setSavingOllama(false);
    }
  };

  // ── AI Provider handlers ───────────────────────────────────────────────────
  const handleSaveAiConfig = async () => {
    setSavingAiConfig(true);
    try {
      await updateAiConfig({ provider: aiProvider, enabled: ollamaConfig.enabled, openrouter_api_key: openrouterKey || undefined, openrouter_model: openrouterModel || undefined });
      toast.success(`AI provider set to ${aiProvider}`);
      refetchAiStatus();
    } catch (err: any) {
      toast.error(err.message || "Error saving AI config");
    } finally {
      setSavingAiConfig(false);
    }
  };

  const handleTestOpenRouter = async () => {
    setTestingOpenRouter(true);
    try {
      const result = await testOpenRouter(openrouterKey || undefined);
      if (result.status === "ok") {
        toast.success(`OpenRouter connected — ${result.models_available} models available`);
        setOpenrouterStatus({ status: "connected", message: `${result.models_available} models available` });
      } else {
        toast.error(result.error || "Connection failed");
        setOpenrouterStatus({ status: "error", message: result.error });
      }
    } catch (err: any) {
      toast.error(err.message || "Connection failed");
      setOpenrouterStatus({ status: "error", message: err.message });
    } finally {
      setTestingOpenRouter(false);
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

  // ── Security handlers ──────────────────────────────────────────────────────
  const handleSaveSSL = async () => {
    setSavingSSL(true);
    try {
      await updateKeycloakRealm({ ssl_required: sslMode });
      toast.success("SSL mode updated");
      refetchRealm();
    } catch (err: any) {
      toast.error(err.message || "Error updating SSL mode");
    } finally {
      setSavingSSL(false);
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
  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <Shield className="h-16 w-16 text-muted-foreground opacity-30" />
        <h2 className="text-xl font-bold">Access Denied</h2>
        <p className="text-muted-foreground text-sm">Settings are only available for administrators.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[900px] mx-auto">
      <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground text-sm mt-1">Configure integrations, notifications, automations, and security</p>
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

        {/* ── INTEGRATIONS (with expand/collapse) ── */}
        {activeTab === "integrations" && (
          <motion.div key="integrations" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-4">
            
            {/* TheHive */}
            <IntegrationCard
              title="TheHive"
              icon={BeeIcon}
              iconColor="#f97316"
              description="SOAR integration — automatic case creation"
              enabled={localChannels.thehive?.enabled ?? false}
              statusInfo={statusData?.channels?.thehive}
              onToggle={() => updateTheHiveField("enabled", !localChannels.thehive?.enabled)}
            >
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  {THEHIVE_FIELDS.map((field) => (
                    <div key={field.name} className="space-y-1">
                      <label className="text-xs text-muted-foreground">{field.label}</label>
                      <Input
                        type={field.secret ? "password" : "text"}
                        placeholder={field.placeholder}
                        value={(localChannels.thehive as any)?.[field.name] ?? ""}
                        onChange={(e) => updateTheHiveField(field.name, e.target.value)}
                        className="bg-cyber-dark border-cyber-border text-sm h-8"
                      />
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-muted-foreground">Severity filter</label>
                  <div className="flex flex-wrap gap-2">
                    {SEVERITIES.map((sev) => {
                      const active = localChannels.thehive?.severity_filter?.includes(sev) ?? false;
                      return (
                        <button key={sev} onClick={() => toggleTheHiveSeverity(sev)}
                          className={`px-2 py-0.5 rounded text-xs border transition-colors ${active ? SEVERITY_BADGE_CLASS[sev] : "border-cyber-border text-muted-foreground"}`}>
                          {sev}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-cyber-border">
                  <Button size="sm" variant="secondary" onClick={handleTestTheHive} disabled={testingChannel === "thehive" || !localChannels.thehive?.enabled}
                    leftIcon={testingChannel === "thehive" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}>Test Connection</Button>
                  <Button size="sm" onClick={handleSaveTheHive} disabled={savingChannel === "thehive"}
                    leftIcon={savingChannel === "thehive" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}>Save</Button>
                </div>
              </div>
            </IntegrationCard>

            {/* AI Provider */}
            <IntegrationCard
              title="AI Provider"
              icon={Bot}
              iconColor="#00f0ff"
              description="AI-powered report generation, regex generation, and finding classification"
              enabled={ollamaConfig.enabled}
              statusInfo={
                aiProvider === "openrouter"
                  ? openrouterStatus ? { status: openrouterStatus.status === "connected" ? "connected" : "error", enabled: true, message: openrouterStatus.message } : undefined
                  : ollamaStatus ?? (ollamaConfig.enabled && !ollamaTestedRef.current ? { status: "warning", enabled: true, message: "Click Load Models to test" } : undefined)
              }
              onToggle={async () => {
                const newEnabled = !ollamaConfig.enabled;
                setOllamaConfig((p) => ({ ...p, enabled: newEnabled }));
                try {
                  await updateAiConfig({ enabled: newEnabled });
                } catch {
                  // Revert on failure
                  setOllamaConfig((p) => ({ ...p, enabled: !newEnabled }));
                  toast.error("Failed to toggle AI provider");
                }
              }}
            >
              <div className="space-y-4">
                {/* Provider selector */}
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Provider</label>
                  <div className="flex gap-2">
                    <Button size="sm" variant={aiProvider === "ollama" ? "default" : "secondary"}
                      onClick={() => setAiProvider("ollama")} className="flex-1">
                      Ollama (Local)
                    </Button>
                    <Button size="sm" variant={aiProvider === "openrouter" ? "default" : "secondary"}
                      onClick={() => setAiProvider("openrouter")} className="flex-1">
                      OpenRouter (Cloud)
                    </Button>
                  </div>
                </div>

                {aiProvider === "ollama" ? (
                  <>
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
                        <Input type="text" placeholder="phi4-mini" value={ollamaConfig.model}
                          onChange={(e) => setOllamaConfig((p) => ({ ...p, model: e.target.value }))}
                          className="bg-cyber-dark border-cyber-border text-sm h-8" />
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">API Key</label>
                      <p className="text-[10px] text-muted-foreground/60">Get your free key at openrouter.ai</p>
                      <div className="flex gap-2">
                        <Input type="password" placeholder="sk-or-..." value={openrouterKey}
                          onChange={(e) => setOpenrouterKey(e.target.value)}
                          className="flex-1 bg-cyber-dark border-cyber-border text-sm h-8" />
                        <Button size="sm" variant="secondary" onClick={handleTestOpenRouter} disabled={testingOpenRouter}
                          leftIcon={testingOpenRouter ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}>Test</Button>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">Model</label>
                      <Input type="text" placeholder="openrouter/auto" value={openrouterModel}
                        onChange={(e) => setOpenrouterModel(e.target.value)}
                        className="bg-cyber-dark border-cyber-border text-sm h-8" />
                    </div>
                  </>
                )}

                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">AI confidence threshold <span className="text-cyber-cyan">{ollamaConfig.ai_confidence_threshold?.toFixed(2) ?? "0.65"}</span></label>
                  <p className="text-[10px] text-muted-foreground/60">Findings below this confidence are sent to AI for classification</p>
                  <input type="range" min="0" max="1" step="0.05"
                    value={ollamaConfig.ai_confidence_threshold ?? 0.65}
                    onChange={(e) => setOllamaConfig((p) => ({ ...p, ai_confidence_threshold: parseFloat(e.target.value) }))}
                    className="w-full h-1.5 accent-cyber-cyan" />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-cyber-border">
                  {aiProvider === "ollama" ? (
                    <Button size="sm" variant="secondary" onClick={handleLoadModels} disabled={loadingModels}
                      leftIcon={loadingModels ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Activity className="h-3.5 w-3.5" />}>Test Connection</Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={handleTestOpenRouter} disabled={testingOpenRouter}
                      leftIcon={testingOpenRouter ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Activity className="h-3.5 w-3.5" />}>Test Connection</Button>
                  )}
                  <Button size="sm" onClick={async () => { await handleSaveAiConfig(); if (aiProvider === "ollama") await handleSaveOllama(); }} disabled={savingOllama || savingAiConfig}
                    leftIcon={(savingOllama || savingAiConfig) ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}>Save</Button>
                </div>
              </div>
            </IntegrationCard>
          </motion.div>
        )}

        {/* ── NOTIFICATIONS (with expand/collapse) ── */}
        {activeTab === "notifications" && (
          <motion.div key="notifications" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-4">
            {(["smtp", "slack", "teams", "webhook"] as const).map((key) => (
              <NotificationCard
                key={key}
                channelKey={key}
                channel={localChannels[key] ?? getDefaultChannel(key)}
                statusInfo={statusData?.channels?.[key === "smtp" ? "email" : key]}
                onToggle={() => handleToggleNotification(key)}
                onSave={handleSaveNotification}
                onTest={handleTestNotification}
                saving={savingChannel === key}
                testing={testingChannel === key}
              />
            ))}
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

        {/* ── SECURITY ── */}
        {activeTab === "security" && (
          <motion.div key="security" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-4">
            <Card className="border-cyber-border">
              <CardHeader icon={<Shield className="h-4 w-4 text-cyber-cyan" />}>
                <CardTitle className="text-sm">Keycloak SSL Mode</CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-4">
                <p className="text-xs text-muted-foreground">
                  Controls whether Keycloak requires SSL/TLS for incoming connections. Changes apply immediately without rebuild.
                </p>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">SSL Required</label>
                  <Select value={sslMode} onValueChange={setSslMode}>
                    <SelectTrigger className="h-8 bg-cyber-dark border-cyber-border text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None — No SSL (development)</SelectItem>
                      <SelectItem value="external">External — SSL for external requests (recommended)</SelectItem>
                      <SelectItem value="all">All — SSL for all requests</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {sslMode !== (realmData?.ssl_required || "none") && (
                  <p className="text-xs text-amber-400 flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    Unsaved changes
                  </p>
                )}
                <div className="flex justify-end pt-3 border-t border-cyber-border">
                  <Button size="sm" onClick={handleSaveSSL} disabled={savingSSL || sslMode === (realmData?.ssl_required || "none")}
                    leftIcon={savingSSL ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}>
                    Apply
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

      </AnimatePresence>

      {/* ── Delete Job Confirmation (simplified) ── */}
      <AnimatePresence>
        {showDeleteModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
            onClick={() => setShowDeleteModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-sm bg-cyber-panel border border-cyber-border rounded-xl p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 rounded-lg bg-red-500/10">
                  <AlertTriangle className="h-5 w-5 text-red-400" />
                </div>
                <h2 className="text-lg font-bold">Confirm deletion</h2>
              </div>
              <p className="text-sm text-muted-foreground mb-6">
                Are you sure you want to delete task &quot;{jobToDelete?.name}&quot;? This action cannot be undone.
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setShowDeleteModal(false)}>Cancel</Button>
                <Button variant="destructive" size="sm" onClick={handleDeleteJob} disabled={deletingJobId !== null}
                  leftIcon={deletingJobId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}>Delete</Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
