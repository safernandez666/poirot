"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  useNotifications, 
  useNotificationsStatus, 
  updateNotificationChannel,
  testNotificationChannel
} from "@/hooks/use-api";
import type { NotificationChannel } from "@/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  Bell,
  Mail,
  MessageSquare,
  Globe,
  AlertCircle,
  Send,
  Save,
  Loader2,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  RefreshCw
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

// ============================================================================
// CONSTANTS (copied from Settings)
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
  thehive:   { label: "TheHive",           icon: AlertCircle,   color: "#f97316", description: "Create cases in TheHive" },
};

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

function getDefaultChannel(name: string): NotificationChannel {
  const base: NotificationChannel = { enabled: false, severity_filter: ["CRITICAL", "HIGH", "MEDIUM"] };
  if (name === "thehive") return { ...base, url: "http://thehive:9000", api_key: "", create_cases: true, severity_filter: ["CRITICAL", "HIGH"] };
  if (name === "slack" || name === "teams") return { ...base, webhook_url: "" };
  if (name === "webhook") return { ...base, url: "", method: "POST" };
  if (name === "pagerduty") return { ...base, routing_key: "" };
  return { ...base, host: "", port: 587, username: "", password: "", from_address: "", from_name: "", to_addresses: "", use_tls: true, email_theme: "dark_cyber" };
}

function getConfigPreview(key: string, channel: NotificationChannel): string {
  if (!channel.enabled) return "";
  switch (key) {
    case "smtp":    return channel.host ? `${channel.host}:${channel.port || 587}` : "";
    case "slack":   return channel.webhook_url ? channel.webhook_url.replace(/^https:\/\//, "").slice(0, 30) + "..." : "";
    case "teams":   return channel.webhook_url ? "Teams webhook configured" : "";
    case "webhook": return channel.url ? channel.url.replace(/^https?:\/\//, "").slice(0, 30) + "..." : "";
    case "pagerduty": return channel.routing_key ? "PagerDuty configured" : "";
    case "thehive": return channel.url ? channel.url.replace(/^https?:\/\//, "").slice(0, 30) + "..." : "";
    default: return "";
  }
}

// ============================================================================
// NOTIFICATION CARD COMPONENT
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
  const isTheHive = channelKey === "thehive";
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<NotificationChannel>(channel);
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  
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
      className={cn(
        "relative rounded-xl border bg-cyber-dark overflow-hidden transition-all",
        expanded ? "border-cyber-cyan/40 shadow-[0_0_20px_rgba(0,240,255,0.1)]" : "border-cyber-border hover:border-cyber-cyan/20"
      )}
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
          <Switch checked={channel.enabled} onCheckedChange={onToggle} disabled={saving} />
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
              <span key={sev} className={cn("px-1.5 py-0.5 rounded text-[10px] border", SEVERITY_BADGE_CLASS[sev])}>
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
                  {isTheHive ? (
                    THEHIVE_FIELDS.map((field) => (
                      <div key={field.name} className="sm:col-span-2">
                        <label className="text-xs text-muted-foreground block mb-1.5">{field.label}</label>
                        <div className="relative">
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
                        </div>
                      </div>
                    ))
                  ) : (
                    fields.map((field) => (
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
                    ))
                  )}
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
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-xs font-medium border transition-all",
                          active ? SEVERITY_BADGE_CLASS[sev] : "border-cyber-border text-muted-foreground hover:border-cyber-border/80"
                        )}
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
                <input 
                  type="range" 
                  min="0" 
                  max="1" 
                  step="0.05"
                  value={draft.min_confidence ?? 0}
                  onChange={(e) => setDraft((prev) => ({ ...prev, min_confidence: parseFloat(e.target.value) }))}
                  className="w-full h-1.5 accent-cyber-cyan" 
                />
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

function StatusBadge({ status, message }: { status: string; message?: string }) {
  const configs: Record<string, { icon: React.ElementType; color: string; label: string }> = {
    connected:      { icon: CheckCircle2, color: "text-green-400",  label: "Connected" },
    not_configured: { icon: AlertCircle,  color: "text-yellow-400", label: "Not configured" },
    disabled:       { icon: AlertCircle,  color: "text-gray-400",   label: "Disabled" },
    error:          { icon: AlertTriangle,color: "text-red-400",    label: "Error" },
    unreachable:    { icon: AlertTriangle,color: "text-red-400",    label: "Unreachable" },
    unauthorized:   { icon: AlertTriangle,color: "text-red-400",    label: "Unauthorized" },
    warning:        { icon: AlertTriangle,color: "text-yellow-400", label: "Warning" },
  };
  const cfg = configs[status] || configs.not_configured;
  const Icon = cfg.icon;
  return (
    <div className="flex items-center gap-1.5 text-xs">
      <Icon className={cn("h-3.5 w-3.5", cfg.color)} />
      <span className={cn("font-medium", cfg.color)}>{cfg.label}</span>
      {message && <span className="text-muted-foreground truncate max-w-[200px]" title={message}>· {message}</span>}
    </div>
  );
}

// ============================================================================
// MAIN PAGE
// ============================================================================

export default function NotificationsPage() {
  const { data: channelsData, loading: channelsLoading, refetch: refetchChannels } = useNotifications();
  const { data: statusData, loading: statusLoading, refetch: refetchStatus } = useNotificationsStatus();
  
  const [localChannels, setLocalChannels] = useState<Record<string, NotificationChannel>>({});
  const [savingChannel, setSavingChannel] = useState<string | null>(null);
  const [testingChannel, setTestingChannel] = useState<string | null>(null);

  const loading = channelsLoading || statusLoading;

  // Initialize local channels when data loads
  useEffect(() => {
    if (channelsData?.channels) {
      setLocalChannels(channelsData.channels);
    }
  }, [channelsData]);

  const handleToggle = async (key: string) => {
    const updated = { ...localChannels[key], enabled: !localChannels[key]?.enabled };
    setLocalChannels((prev) => ({ ...prev, [key]: updated }));
    try {
      await updateNotificationChannel(key, updated);
      toast.success(`${CHANNEL_META[key]?.label || key} ${updated.enabled ? "enabled" : "disabled"}`);
      refetchStatus();
      refetchChannels();
    } catch (err: any) {
      setLocalChannels((prev) => ({ ...prev, [key]: localChannels[key] }));
      toast.error(err.message || "Failed to toggle channel");
    }
  };

  const handleSave = async (key: string, data: NotificationChannel) => {
    setSavingChannel(key);
    try {
      const result = await updateNotificationChannel(key, data);
      toast.success(`${CHANNEL_META[key]?.label || key} saved`);
      if (result?.restart_required) {
        toast.message("Restart required", { description: "Restart containers to apply changes." });
      }
      setLocalChannels((prev) => ({ ...prev, [key]: data }));
      refetchStatus();
      refetchChannels();
    } catch (err: any) {
      toast.error(err.message || "Error saving");
    } finally {
      setSavingChannel(null);
    }
  };

  const handleTest = async (key: string, data: NotificationChannel) => {
    setTestingChannel(key);
    try {
      const result = await testNotificationChannel(key, data);
      if (result.status === "sent") {
        toast.success(`Test sent via ${CHANNEL_META[key]?.label || key}`);
      } else {
        toast.error(`Error: ${result.error || "Connection failed"}`);
      }
    } catch (err: any) {
      toast.error(err.message || "Connection error");
    } finally {
      setTestingChannel(null);
    }
  };

  const channelKeys = ["smtp", "slack", "teams", "webhook", "pagerduty", "thehive"];

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Bell className="h-6 w-6 text-cyber-cyan" />
            Notifications
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Configure notification channels for alerts and reports
          </p>
        </div>
        <button
          onClick={() => { refetchChannels(); refetchStatus(); }}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 rounded-lg border border-cyber-border text-muted-foreground text-sm font-medium hover:text-foreground hover:border-cyber-cyan/30 transition-colors"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {/* Summary */}
      {!loading && statusData && (
        <div className="flex items-center gap-4 p-4 rounded-xl bg-cyber-panel border border-cyber-border">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-green-500" />
            <span className="text-sm text-muted-foreground">
              {Object.values(statusData.channels).filter(c => c.status === "connected").length} connected
            </span>
          </div>
          <div className="w-px h-4 bg-cyber-border" />
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-yellow-500" />
            <span className="text-sm text-muted-foreground">
              {Object.values(statusData.channels).filter(c => c.status === "not_configured").length} not configured
            </span>
          </div>
          <div className="w-px h-4 bg-cyber-border" />
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-gray-500" />
            <span className="text-sm text-muted-foreground">
              {Object.values(statusData.channels).filter(c => !c.enabled).length} disabled
            </span>
          </div>
        </div>
      )}

      {/* Channel Cards */}
      <div className="space-y-4">
        {loading
          ? channelKeys.map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)
          : channelKeys.map((key) => (
              <NotificationCard
                key={key}
                channelKey={key}
                channel={localChannels[key] ?? getDefaultChannel(key)}
                statusInfo={statusData?.channels?.[key === "smtp" ? "email" : key]}
                onToggle={() => handleToggle(key)}
                onSave={handleSave}
                onTest={handleTest}
                saving={savingChannel === key}
                testing={testingChannel === key}
              />
            ))}
        }
      </div>
    </div>
  );
}
