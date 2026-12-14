"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Settings,
  Bell,
  Zap,
  Plug,
  Shield,
  Mail,
  MessageSquare,
  Webhook,
  Clock,
  CheckCircle,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Save,
  ChevronRight,
  ExternalLink,
  Terminal,
  Calendar,
  Repeat,
  Plus,
  Trash2,
  Edit3,
  ToggleLeft,
  ToggleRight,
  Radio,
  Wifi,
  WifiOff,
  Database,
  HardDrive,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

// ============================================================================
// TYPES
// ============================================================================

interface Integration {
  id: string;
  name: string;
  type: "thehive" | "slack" | "email" | "webhook" | "jira";
  status: "connected" | "error" | "disconnected";
  enabled: boolean;
  lastSync?: string;
  config: Record<string, string>;
}

interface NotificationChannel {
  id: string;
  name: string;
  type: "slack" | "email" | "webhook";
  enabled: boolean;
  recipients: string;
  events: string[];
}

interface Automation {
  id: string;
  name: string;
  trigger: string;
  action: string;
  enabled: boolean;
  lastRun?: string;
  runCount: number;
}

// ============================================================================
// MOCK DATA
// ============================================================================

const MOCK_INTEGRATIONS: Integration[] = [
  {
    id: "1",
    name: "TheHive",
    type: "thehive",
    status: "connected",
    enabled: true,
    lastSync: "2 min ago",
    config: { url: "http://thehive:9000", apiKey: "***" },
  },
  {
    id: "2",
    name: "Slack Security",
    type: "slack",
    status: "connected",
    enabled: true,
    lastSync: "5 min ago",
    config: { channel: "#security-alerts" },
  },
  {
    id: "3",
    name: "Email Gateway",
    type: "email",
    status: "error",
    enabled: false,
    config: { smtp: "smtp.company.com" },
  },
  {
    id: "4",
    name: "Custom Webhook",
    type: "webhook",
    status: "disconnected",
    enabled: false,
    config: { url: "" },
  },
];

const MOCK_NOTIFICATIONS: NotificationChannel[] = [
  {
    id: "1",
    name: "Critical Alerts",
    type: "slack",
    enabled: true,
    recipients: "#security-critical",
    events: ["CRITICAL", "HIGH"],
  },
  {
    id: "2",
    name: "Daily Digest",
    type: "email",
    enabled: true,
    recipients: "security@company.com",
    events: ["DAILY_SUMMARY"],
  },
  {
    id: "3",
    name: "Webhook Events",
    type: "webhook",
    enabled: false,
    recipients: "https://api.company.com/webhooks",
    events: ["ALL"],
  },
];

const MOCK_AUTOMATIONS: Automation[] = [
  {
    id: "1",
    name: "Auto-escalate Critical",
    trigger: "Alert severity = CRITICAL",
    action: "Create TheHive case + Notify Slack",
    enabled: true,
    lastRun: "10 min ago",
    runCount: 45,
  },
  {
    id: "2",
    name: "Daily Scan Schedule",
    trigger: "Every day at 02:00",
    action: "Run full scan on all sources",
    enabled: true,
    lastRun: "8 hours ago",
    runCount: 128,
  },
  {
    id: "3",
    name: "Auto-close False Positives",
    trigger: "Alert marked as False Positive",
    action: "Close alert + Update TheHive",
    enabled: false,
    runCount: 0,
  },
];

// ============================================================================
// UTILITY COMPONENTS
// ============================================================================

function Toggle({ enabled, onChange }: { enabled: boolean; onChange: () => void }) {
  return (
    <button
      onClick={onChange}
      className={`
        relative inline-flex h-6 w-11 items-center rounded-full transition-colors
        ${enabled ? "bg-cyber-cyan" : "bg-cyber-border"}
      `}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${enabled ? "translate-x-6" : "translate-x-1"}`} />
    </button>
  );
}

function StatusBadge({ status }: { status: string }) {
  const configs: Record<string, { color: string; icon: React.ElementType; label: string }> = {
    connected: { color: "#22c55e", icon: CheckCircle, label: "Connected" },
    error: { color: "#ef4444", icon: XCircle, label: "Error" },
    disconnected: { color: "#6b7280", icon: WifiOff, label: "Disconnected" },
  };
  const config = configs[status] || configs.disconnected;
  const Icon = config.icon;

  return (
    <div className="flex items-center gap-1.5">
      <Icon className="h-3.5 w-3.5" style={{ color: config.color }} />
      <span className="text-xs" style={{ color: config.color }}>{config.label}</span>
    </div>
  );
}

// ============================================================================
// INTEGRATION CARD
// ============================================================================

const INTEGRATION_ICONS: Record<string, { icon: React.ElementType; color: string }> = {
  thehive: { icon: Shield, color: "#f97316" },
  slack: { icon: MessageSquare, color: "#a855f7" },
  email: { icon: Mail, color: "#3b82f6" },
  webhook: { icon: Webhook, color: "#22c55e" },
  jira: { icon: ExternalLink, color: "#3b82f6" },
};

function IntegrationCard({
  integration,
  onToggle,
  onConfigure,
}: {
  integration: Integration;
  onToggle: (id: string) => void;
  onConfigure: (id: string) => void;
}) {
  const { icon: Icon, color } = INTEGRATION_ICONS[integration.type] || INTEGRATION_ICONS.webhook;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`
        relative p-5 rounded-xl border bg-cyber-dark
        ${integration.enabled && integration.status === "connected"
          ? "border-cyber-cyan/30 shadow-lg shadow-cyber-cyan/5"
          : "border-cyber-border"
        }
        transition-all hover:border-cyber-cyan/40
      `}
    >
      {/* Status indicator bar */}
      <div
        className="absolute left-0 top-0 bottom-0 w-1 rounded-l-xl"
        style={{
          backgroundColor: integration.status === "connected" ? "#22c55e" : integration.status === "error" ? "#ef4444" : "#6b7280",
        }}
      />

      <div className="pl-4">
        {/* Header */}
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div
              className="p-2.5 rounded-lg bg-cyber-panel"
              style={{ borderLeft: `3px solid ${color}` }}
            >
              <Icon className="h-5 w-5" style={{ color }} />
            </div>
            <div>
              <h3 className="font-semibold">{integration.name}</h3>
              <StatusBadge status={integration.status} />
            </div>
          </div>
          <Toggle enabled={integration.enabled} onChange={() => onToggle(integration.id)} />
        </div>

        {/* Info */}
        {integration.enabled && (
          <div className="space-y-2 mb-4">
            {Object.entries(integration.config).slice(0, 1).map(([key, value]) => (
              <div key={key} className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground capitalize">{key}:</span>
                <span className="font-mono text-cyber-cyan">{value}</span>
              </div>
            ))}
            {integration.lastSync && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <RefreshCw className="h-3 w-3" />
                Last sync: {integration.lastSync}
              </div>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-cyber-border">
          <button
            onClick={() => onConfigure(integration.id)}
            className="flex items-center gap-1 text-sm text-cyber-cyan hover:underline"
          >
            Configure
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          {integration.status === "error" && (
            <Badge variant="outline" className="text-red-400 border-red-500/30 text-xs">
              <AlertTriangle className="h-3 w-3 mr-1" />
              Needs attention
            </Badge>
          )}
        </div>
      </div>
    </motion.div>
  );
}

// ============================================================================
// NOTIFICATION ROW
// ============================================================================

function NotificationRow({
  notification,
  onToggle,
  onEdit,
  onDelete,
}: {
  notification: NotificationChannel;
  onToggle: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const icons: Record<string, React.ElementType> = {
    slack: MessageSquare,
    email: Mail,
    webhook: Webhook,
  };
  const Icon = icons[notification.type] || Mail;

  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      className="
        flex items-center gap-4 p-4 rounded-lg bg-cyber-dark border border-cyber-border
        hover:border-cyber-cyan/30 transition-colors
      "
    >
      <div className="p-2 rounded-lg bg-cyber-panel">
        <Icon className="h-4 w-4 text-cyber-cyan" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h4 className="font-medium">{notification.name}</h4>
          <Badge variant="ghost" className="text-[10px] uppercase">{notification.type}</Badge>
        </div>
        <p className="text-sm text-muted-foreground truncate">{notification.recipients}</p>
        <div className="flex gap-1 mt-1">
          {notification.events.map((event) => (
            <Badge key={event} variant="outline" className="text-[10px]">
              {event}
            </Badge>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Toggle enabled={notification.enabled} onChange={() => onToggle(notification.id)} />
        <button
          onClick={() => onEdit(notification.id)}
          className="p-2 rounded-lg text-muted-foreground hover:text-cyber-cyan hover:bg-cyber-cyan/10 transition-colors"
        >
          <Edit3 className="h-4 w-4" />
        </button>
        <button
          onClick={() => onDelete(notification.id)}
          className="p-2 rounded-lg text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </motion.div>
  );
}

// ============================================================================
// AUTOMATION CARD
// ============================================================================

function AutomationCard({
  automation,
  onToggle,
  onRun,
  onDelete,
}: {
  automation: Automation;
  onToggle: (id: string) => void;
  onRun: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`
        p-5 rounded-xl border bg-cyber-dark
        ${automation.enabled ? "border-cyber-cyan/20" : "border-cyber-border"}
        transition-all
      `}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${automation.enabled ? "bg-cyber-cyan/10" : "bg-cyber-panel"}`}>
            <Zap className={`h-5 w-5 ${automation.enabled ? "text-cyber-cyan" : "text-muted-foreground"}`} />
          </div>
          <div>
            <h3 className="font-semibold">{automation.name}</h3>
            <div className="flex items-center gap-2 mt-1">
              <Badge
                variant={automation.enabled ? "default" : "outline"}
                className={`text-[10px] ${automation.enabled ? "bg-cyber-cyan/20 text-cyber-cyan" : ""}`}
              >
                {automation.enabled ? "Active" : "Paused"}
              </Badge>
              <span className="text-xs text-muted-foreground">
                Ran {automation.runCount} times
              </span>
            </div>
          </div>
        </div>
        <Toggle enabled={automation.enabled} onChange={() => onToggle(automation.id)} />
      </div>

      {/* Trigger & Action */}
      <div className="space-y-3 mb-4">
        <div className="flex items-start gap-3 p-3 rounded-lg bg-cyber-black/50">
          <Radio className="h-4 w-4 text-amber-400 mt-0.5" />
          <div>
            <div className="text-xs text-muted-foreground uppercase tracking-wider">When</div>
            <div className="text-sm">{automation.trigger}</div>
          </div>
        </div>
        <div className="flex items-start gap-3 p-3 rounded-lg bg-cyber-black/50">
          <Zap className="h-4 w-4 text-cyber-cyan mt-0.5" />
          <div>
            <div className="text-xs text-muted-foreground uppercase tracking-wider">Then</div>
            <div className="text-sm">{automation.action}</div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-3 border-t border-cyber-border">
        <div className="text-xs text-muted-foreground">
          {automation.lastRun ? `Last run: ${automation.lastRun}` : "Never run"}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onRun(automation.id)}
            disabled={!automation.enabled}
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1" />
            Run Now
          </Button>
          <button
            onClick={() => onDelete(automation.id)}
            className="p-2 rounded-lg text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </motion.div>
  );
}

// ============================================================================
// MAIN PAGE
// ============================================================================

type TabType = "integrations" | "notifications" | "automations";

export default function SettingsPageCentered() {
  const [activeTab, setActiveTab] = useState<TabType>("integrations");
  
  const [integrations, setIntegrations] = useState<Integration[]>(MOCK_INTEGRATIONS);
  const [notifications, setNotifications] = useState<NotificationChannel[]>(MOCK_NOTIFICATIONS);
  const [automations, setAutomations] = useState<Automation[]>(MOCK_AUTOMATIONS);

  const tabs = [
    { id: "integrations" as TabType, label: "Integrations", icon: Plug, description: "Connect external services" },
    { id: "notifications" as TabType, label: "Notifications", icon: Bell, description: "Configure alert channels" },
    { id: "automations" as TabType, label: "Automations", icon: Zap, description: "Set up automated workflows" },
  ];

  const handleToggleIntegration = (id: string) => {
    setIntegrations((prev) =>
      prev.map((i) => (i.id === id ? { ...i, enabled: !i.enabled } : i))
    );
  };

  const handleToggleNotification = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, enabled: !n.enabled } : n))
    );
  };

  const handleToggleAutomation = (id: string) => {
    setAutomations((prev) =>
      prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
    );
  };

  return (
    <div className="min-h-screen bg-cyber-black">
      {/* Header */}
      <div className="border-b border-cyber-border bg-cyber-dark/50">
        <div className="max-w-5xl mx-auto px-6 py-8">
          <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 rounded-lg bg-cyber-cyan/10">
                <Settings className="h-6 w-6 text-cyber-cyan" />
              </div>
              <h1 className="text-3xl font-bold">Settings</h1>
            </div>
            <p className="text-muted-foreground text-lg">
              Configure integrations, notifications, and scheduled tasks
            </p>
          </motion.div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="border-b border-cyber-border">
        <div className="max-w-5xl mx-auto px-6">
          <div className="flex gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`
                  relative px-6 py-4 text-sm font-medium transition-all
                  ${activeTab === tab.id ? "text-cyber-cyan" : "text-muted-foreground hover:text-foreground"}
                `}
              >
                <div className="flex items-center gap-2">
                  <tab.icon className="h-4 w-4" />
                  {tab.label}
                </div>
                {activeTab === tab.id && (
                  <motion.div
                    layoutId="activeTab"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-cyber-cyan"
                  />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-5xl mx-auto px-6 py-8">
        <AnimatePresence mode="wait">
          {/* INTEGRATIONS TAB */}
          {activeTab === "integrations" && (
            <motion.div
              key="integrations"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold">Connected Services</h2>
                  <p className="text-sm text-muted-foreground">
                    Manage integrations with external platforms
                  </p>
                </div>
                <Button leftIcon={<Plus className="h-4 w-4" />}>
                  Add Integration
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {integrations.map((integration) => (
                  <IntegrationCard
                    key={integration.id}
                    integration={integration}
                    onToggle={handleToggleIntegration}
                    onConfigure={(id) => toast.info(`Configure ${id}`)}
                  />
                ))}
              </div>
            </motion.div>
          )}

          {/* NOTIFICATIONS TAB */}
          {activeTab === "notifications" && (
            <motion.div
              key="notifications"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold">Notification Channels</h2>
                  <p className="text-sm text-muted-foreground">
                    Configure how and where you receive alerts
                  </p>
                </div>
                <Button leftIcon={<Plus className="h-4 w-4" />}>
                  Add Channel
                </Button>
              </div>

              <div className="space-y-3">
                {notifications.map((notification) => (
                  <NotificationRow
                    key={notification.id}
                    notification={notification}
                    onToggle={handleToggleNotification}
                    onEdit={(id) => toast.info(`Edit ${id}`)}
                    onDelete={(id) => {
                      setNotifications((prev) => prev.filter((n) => n.id !== id));
                      toast.success("Notification deleted");
                    }}
                  />
                ))}
              </div>

              {/* Default Settings */}
              <Card>
                <CardHeader>
                  <CardTitle>Default Settings</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between py-2">
                    <div>
                      <div className="font-medium">Minimum Severity</div>
                      <div className="text-sm text-muted-foreground">Only send notifications for alerts above this severity</div>
                    </div>
                    <select className="px-3 py-1.5 rounded-lg bg-cyber-dark border border-cyber-border text-sm">
                      <option>CRITICAL</option>
                      <option>HIGH</option>
                      <option>MEDIUM</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <div>
                      <div className="font-medium">Batch Notifications</div>
                      <div className="text-sm text-muted-foreground">Group multiple alerts into a single notification</div>
                    </div>
                    <Toggle enabled={true} onChange={() => {}} />
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}

          {/* AUTOMATIONS TAB */}
          {activeTab === "automations" && (
            <motion.div
              key="automations"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold">Automated Workflows</h2>
                  <p className="text-sm text-muted-foreground">
                    Set up rules that run automatically when events occur
                  </p>
                </div>
                <Button leftIcon={<Plus className="h-4 w-4" />}>
                  Create Automation
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {automations.map((automation) => (
                  <AutomationCard
                    key={automation.id}
                    automation={automation}
                    onToggle={handleToggleAutomation}
                    onRun={(id) => toast.success("Automation triggered")}
                    onDelete={(id) => {
                      setAutomations((prev) => prev.filter((a) => a.id !== id));
                      toast.success("Automation deleted");
                    }}
                  />
                ))}
              </div>

              {/* Schedule Info */}
              <Card className="bg-cyber-cyan/5 border-cyber-cyan/20">
                <CardContent className="p-4 flex items-center gap-4">
                  <Clock className="h-8 w-8 text-cyber-cyan" />
                  <div className="flex-1">
                    <h4 className="font-medium">Scheduled Tasks</h4>
                    <p className="text-sm text-muted-foreground">
                      Configure system-wide scheduled scans and maintenance tasks
                    </p>
                  </div>
                  <Button variant="secondary" size="sm">
                    View Schedule
                  </Button>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
