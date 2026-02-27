"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Settings,
  Bell,
  Shield,
  Database,
  RefreshCw,
  Save,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Mail,
  MessageSquare,
  Webhook,
  Radio,
  Clock,
  ToggleLeft,
  ToggleRight,
  ChevronRight,
  ExternalLink,
  Terminal,
  Cpu,
  HardDrive,
  Wifi,
  Lock,
  Eye,
  EyeOff,
  Upload,
  Download,
  Trash2,
} from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

// ============================================================================
// TYPES
// ============================================================================

interface NotificationChannel {
  id: string;
  name: string;
  type: "slack" | "email" | "webhook" | "thehive";
  enabled: boolean;
  config: Record<string, string>;
  status: "connected" | "error" | "not_configured";
  lastTest?: string;
}

interface SystemStatus {
  component: string;
  status: "healthy" | "warning" | "error";
  message: string;
  lastCheck: string;
}

// ============================================================================
// MOCK DATA
// ============================================================================

const MOCK_CHANNELS: NotificationChannel[] = [
  {
    id: "1",
    name: "Slack Security Channel",
    type: "slack",
    enabled: true,
    config: { webhook: "https://hooks.slack.com/..." },
    status: "connected",
    lastTest: "2 min ago",
  },
  {
    id: "2",
    name: "Security Team Email",
    type: "email",
    enabled: true,
    config: { smtp: "smtp.company.com", port: "587" },
    status: "connected",
    lastTest: "1 hour ago",
  },
  {
    id: "3",
    name: "TheHive Integration",
    type: "thehive",
    enabled: false,
    config: { url: "http://thehive:9000" },
    status: "not_configured",
  },
  {
    id: "4",
    name: "Custom Webhook",
    type: "webhook",
    enabled: false,
    config: { url: "" },
    status: "not_configured",
  },
];

const MOCK_SYSTEM_STATUS: SystemStatus[] = [
  { component: "API", status: "healthy", message: "Running normally", lastCheck: "Just now" },
  { component: "Scanner", status: "healthy", message: "Ready", lastCheck: "Just now" },
  { component: "Database", status: "healthy", message: "Connected", lastCheck: "Just now" },
  { component: "TheHive", status: "warning", message: "Not configured", lastCheck: "5 min ago" },
];

// ============================================================================
// UTILITY COMPONENTS
// ============================================================================

function Toggle({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: () => void;
}) {
  return (
    <button
      onClick={onChange}
      className={`
        relative inline-flex h-6 w-11 items-center rounded-full transition-colors
        ${enabled ? "bg-cyber-cyan" : "bg-cyber-border"}
      `}
    >
      <span
        className={`
          inline-block h-4 w-4 transform rounded-full bg-white transition-transform
          ${enabled ? "translate-x-6" : "translate-x-1"}
        `}
      />
    </button>
  );
}

function StatusIndicator({ status }: { status: string }) {
  const configs = {
    healthy: { color: "#22c55e", bg: "bg-green-500", icon: CheckCircle },
    connected: { color: "#22c55e", bg: "bg-green-500", icon: CheckCircle },
    warning: { color: "#eab308", bg: "bg-yellow-500", icon: AlertTriangle },
    error: { color: "#ef4444", bg: "bg-red-500", icon: XCircle },
    not_configured: { color: "#6b7280", bg: "bg-gray-500", icon: Settings },
  };
  const config = configs[status as keyof typeof configs] || configs.not_configured;
  const Icon = config.icon;

  return (
    <div className="flex items-center gap-1.5">
      <div
        className={`w-2 h-2 rounded-full ${config.bg} ${status === "healthy" || status === "connected" ? "animate-pulse" : ""}`}
      />
      <span className="text-xs capitalize" style={{ color: config.color }}>
        {status.replace("_", " ")}
      </span>
    </div>
  );
}

// ============================================================================
// NOTIFICATION CHANNEL CARD
// ============================================================================

const CHANNEL_ICONS = {
  slack: { icon: MessageSquare, color: "#a855f7" },
  email: { icon: Mail, color: "#3b82f6" },
  thehive: { icon: Shield, color: "#f97316" },
  webhook: { icon: Webhook, color: "#22c55e" },
};

function ChannelCard({
  channel,
  onToggle,
  onTest,
}: {
  channel: NotificationChannel;
  onToggle: (id: string) => void;
  onTest: (id: string) => void;
}) {
  const { icon: Icon, color } = CHANNEL_ICONS[channel.type];
  const [expanded, setExpanded] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="
        p-4 rounded-xl border border-cyber-border bg-cyber-dark
        hover:border-cyber-cyan/30 transition-all
      "
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div
            className="p-2.5 rounded-lg bg-cyber-panel"
            style={{ borderLeft: `3px solid ${color}` }}
          >
            <Icon className="h-5 w-5" style={{ color }} />
          </div>
          <div>
            <h3 className="font-medium text-sm">{channel.name}</h3>
            <div className="flex items-center gap-2 mt-1">
              <StatusIndicator status={channel.status} />
              {channel.lastTest && (
                <span className="text-xs text-muted-foreground">
                  Tested {channel.lastTest}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onTest(channel.id)}
            className="
              px-2 py-1 rounded text-xs text-muted-foreground
              hover:text-cyber-cyan hover:bg-cyber-cyan/10
              transition-colors
            "
          >
            Test
          </button>
          <Toggle enabled={channel.enabled} onChange={() => onToggle(channel.id)} />
        </div>
      </div>

      {/* Config Preview */}
      {channel.enabled && Object.keys(channel.config).length > 0 && (
        <div className="mt-3 pt-3 border-t border-cyber-border">
          <div className="font-mono text-xs text-muted-foreground">
            {Object.entries(channel.config).slice(0, 1).map(([key, value]) => (
              <div key={key}>
                {key}: <span className="text-cyber-cyan">{value}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}

// ============================================================================
// SYSTEM STATUS COMPONENT
// ============================================================================

function SystemStatusCard({ status }: { status: SystemStatus }) {
  const configs = {
    healthy: { icon: CheckCircle, color: "#22c55e" },
    warning: { icon: AlertTriangle, color: "#eab308" },
    error: { icon: XCircle, color: "#ef4444" },
  };
  const config = configs[status.status];
  const Icon = config.icon;

  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-cyber-dark border border-cyber-border">
      <Icon className="h-5 w-5" style={{ color: config.color }} />
      <div className="flex-1">
        <div className="flex items-center justify-between">
          <span className="font-medium text-sm">{status.component}</span>
          <span className="text-xs text-muted-foreground">{status.lastCheck}</span>
        </div>
        <p className="text-xs text-muted-foreground">{status.message}</p>
      </div>
    </div>
  );
}

// ============================================================================
// SETTING ROW COMPONENT
// ============================================================================

function SettingRow({
  icon: Icon,
  title,
  description,
  value,
  onChange,
  type = "toggle",
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  value: boolean | string;
  onChange: (value: any) => void;
  type?: "toggle" | "select" | "input";
}) {
  return (
    <div className="flex items-center justify-between py-4 border-b border-cyber-border last:border-0">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-cyber-panel">
          <Icon className="h-4 w-4 text-cyber-cyan" />
        </div>
        <div>
          <h4 className="font-medium text-sm">{title}</h4>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
      </div>

      {type === "toggle" && (
        <Toggle enabled={value as boolean} onChange={() => onChange(!value)} />
      )}
      {type === "input" && (
        <Input
          value={value as string}
          onChange={(e) => onChange(e.target.value)}
          className="w-32 bg-cyber-dark border-cyber-border text-sm"
        />
      )}
      {type === "select" && (
        <select
          value={value as string}
          onChange={(e) => onChange(e.target.value)}
          className="
            px-3 py-1.5 rounded-lg bg-cyber-dark border border-cyber-border
            text-sm text-muted-foreground
          "
        >
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
          <option value="critical">Critical</option>
        </select>
      )}
    </div>
  );
}

// ============================================================================
// MAIN PAGE
// ============================================================================

export default function SettingsPage() {
  const [channels, setChannels] = useState<NotificationChannel[]>(MOCK_CHANNELS);
  const [activeTab, setActiveTab] = useState<"general" | "notifications" | "system">("general");

  // General Settings
  const [generalSettings, setGeneralSettings] = useState({
    autoRefresh: true,
    refreshInterval: "30",
    darkMode: true,
    showNotifications: true,
    compactView: false,
  });

  // Security Settings
  const [securitySettings, setSecuritySettings] = useState({
    minSeverity: "medium",
    autoEscalate: true,
    encryptData: true,
    auditLog: true,
  });

  const handleToggleChannel = (id: string) => {
    setChannels((prev) =>
      prev.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c))
    );
  };

  const handleTestChannel = (id: string) => {
    toast.success("Test notification sent");
    setChannels((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, lastTest: "Just now", status: "connected" } : c
      )
    );
  };

  const handleSave = () => {
    toast.success("Settings saved successfully");
  };

  const tabs = [
    { id: "general", label: "General", icon: Settings },
    { id: "notifications", label: "Notifications", icon: Bell },
    { id: "system", label: "System", icon: Cpu },
  ];

  return (
    <>
      <Sidebar />
      <main className="flex-1 overflow-y-auto bg-cyber-grid">
        <div className="p-6 max-w-[1200px] mx-auto">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6"
          >
            <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Configure your dashboard preferences
            </p>
          </motion.div>

          {/* Tabs */}
          <div className="flex items-center gap-1 p-1 mb-6 rounded-lg bg-cyber-dark border border-cyber-border w-fit">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`
                  flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all
                  ${
                    activeTab === tab.id
                      ? "bg-cyber-cyan/20 text-cyber-cyan"
                      : "text-muted-foreground hover:text-foreground"
                  }
                `}
              >
                <tab.icon className="h-4 w-4" />
                {tab.label}
              </button>
            ))}
          </div>

          {/* Content */}
          <AnimatePresence mode="wait">
            {activeTab === "general" && (
              <motion.div
                key="general"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                {/* Appearance */}
                <Card>
                  <CardHeader icon={<Settings className="h-4 w-4 text-cyber-cyan" />}>
                    <CardTitle>Appearance</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <SettingRow
                      icon={Clock}
                      title="Auto Refresh"
                      description="Automatically refresh dashboard data"
                      value={generalSettings.autoRefresh}
                      onChange={(v) => setGeneralSettings({ ...generalSettings, autoRefresh: v })}
                    />
                    <SettingRow
                      icon={RefreshCw}
                      title="Refresh Interval"
                      description="How often to refresh data (seconds)"
                      value={generalSettings.refreshInterval}
                      onChange={(v) => setGeneralSettings({ ...generalSettings, refreshInterval: v })}
                      type="input"
                    />
                    <SettingRow
                      icon={Settings}
                      title="Compact View"
                      description="Show more information with less spacing"
                      value={generalSettings.compactView}
                      onChange={(v) => setGeneralSettings({ ...generalSettings, compactView: v })}
                    />
                  </CardContent>
                </Card>

                {/* Security */}
                <Card>
                  <CardHeader icon={<Shield className="h-4 w-4 text-cyber-cyan" />}>
                    <CardTitle>Security</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <SettingRow
                      icon={AlertTriangle}
                      title="Minimum Severity"
                      description="Only show alerts above this severity"
                      value={securitySettings.minSeverity}
                      onChange={(v) => setSecuritySettings({ ...securitySettings, minSeverity: v })}
                      type="select"
                    />
                    <SettingRow
                      icon={Shield}
                      title="Auto-escalate Critical"
                      description="Automatically escalate critical alerts"
                      value={securitySettings.autoEscalate}
                      onChange={(v) => setSecuritySettings({ ...securitySettings, autoEscalate: v })}
                    />
                    <SettingRow
                      icon={Lock}
                      title="Encrypt Data"
                      description="Encrypt sensitive data in transit"
                      value={securitySettings.encryptData}
                      onChange={(v) => setSecuritySettings({ ...securitySettings, encryptData: v })}
                    />
                  </CardContent>
                </Card>
              </motion.div>
            )}

            {activeTab === "notifications" && (
              <motion.div
                key="notifications"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                {/* Channels */}
                <Card>
                  <CardHeader icon={<Bell className="h-4 w-4 text-cyber-cyan" />}>
                    <CardTitle>Notification Channels</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      {channels.map((channel) => (
                        <ChannelCard
                          key={channel.id}
                          channel={channel}
                          onToggle={handleToggleChannel}
                          onTest={handleTestChannel}
                        />
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Webhook Config */}
                <Card>
                  <CardHeader icon={<Webhook className="h-4 w-4 text-cyber-cyan" />}>
                    <CardTitle>Webhook Configuration</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div>
                        <label className="text-sm text-muted-foreground mb-1 block">
                          Webhook URL
                        </label>
                        <Input
                          placeholder="https://your-webhook-endpoint.com"
                          className="bg-cyber-dark border-cyber-border"
                        />
                      </div>
                      <div>
                        <label className="text-sm text-muted-foreground mb-1 block">
                          Secret Header (optional)
                        </label>
                        <Input
                          type="password"
                          placeholder="X-Webhook-Secret"
                          className="bg-cyber-dark border-cyber-border"
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )}

            {activeTab === "system" && (
              <motion.div
                key="system"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                {/* System Status */}
                <Card>
                  <CardHeader icon={<Cpu className="h-4 w-4 text-cyber-cyan" />}>
                    <CardTitle>System Status</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {MOCK_SYSTEM_STATUS.map((status) => (
                        <SystemStatusCard key={status.component} status={status} />
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Maintenance */}
                <Card>
                  <CardHeader icon={<Database className="h-4 w-4 text-cyber-cyan" />}>
                    <CardTitle>Maintenance</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between p-3 rounded-lg bg-cyber-dark border border-cyber-border">
                        <div className="flex items-center gap-3">
                          <Download className="h-4 w-4 text-cyber-cyan" />
                          <div>
                            <h4 className="font-medium text-sm">Export Data</h4>
                            <p className="text-xs text-muted-foreground">
                              Download all alerts and configuration
                            </p>
                          </div>
                        </div>
                        <Button variant="secondary" size="sm">
                          Export
                        </Button>
                      </div>

                      <div className="flex items-center justify-between p-3 rounded-lg bg-cyber-dark border border-cyber-border">
                        <div className="flex items-center gap-3">
                          <Upload className="h-4 w-4 text-cyber-cyan" />
                          <div>
                            <h4 className="font-medium text-sm">Import Data</h4>
                            <p className="text-xs text-muted-foreground">
                              Restore from backup file
                            </p>
                          </div>
                        </div>
                        <Button variant="secondary" size="sm">
                          Import
                        </Button>
                      </div>

                      <div className="flex items-center justify-between p-3 rounded-lg bg-cyber-dark border border-cyber-border border-red-500/30">
                        <div className="flex items-center gap-3">
                          <Trash2 className="h-4 w-4 text-red-400" />
                          <div>
                            <h4 className="font-medium text-sm text-red-400">
                              Clear All Data
                            </h4>
                            <p className="text-xs text-muted-foreground">
                              Permanently delete all alerts (cannot be undone)
                            </p>
                          </div>
                        </div>
                        <Button variant="danger" size="sm">
                          Clear
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Version */}
                <Card>
                  <CardHeader icon={<Terminal className="h-4 w-4 text-cyber-cyan" />}>
                    <CardTitle>Version Information</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="text-muted-foreground">Dashboard Version</span>
                        <p className="font-mono text-cyber-cyan">v2.0.0-cyber</p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">API Version</span>
                        <p className="font-mono">v1.4.2</p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Scanner Version</span>
                        <p className="font-mono">v1.2.0</p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Last Updated</span>
                        <p className="font-mono">2024-02-26</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Save Button */}
          <div className="mt-6 flex justify-end">
            <Button onClick={handleSave} leftIcon={<Save className="h-4 w-4" />}>
              Save Changes
            </Button>
          </div>
        </div>
      </main>
    </>
  );
}
