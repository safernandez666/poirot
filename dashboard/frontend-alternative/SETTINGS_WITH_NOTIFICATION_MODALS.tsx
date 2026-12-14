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
  CheckCircle,
  XCircle,
  AlertTriangle,
  Plus,
  Trash2,
  Edit3,
  ChevronRight,
  ExternalLink,
  Clock,
  Save,
  Eye,
  EyeOff,
  TestTube,
} from "lucide-react";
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
  events: string[];
}

// ============================================================================
// MOCK DATA - Extended with more config options
// ============================================================================

const MOCK_CHANNELS: NotificationChannel[] = [
  {
    id: "1",
    name: "Slack Security Channel",
    type: "slack",
    enabled: true,
    config: { 
      webhook_url: "https://hooks.slack.com/services/T000/B000/XXXX",
      channel: "#security-alerts",
      username: "Poirot Bot",
      icon_emoji: ":shield:"
    },
    status: "connected",
    lastTest: "2 min ago",
    events: ["CRITICAL", "HIGH", "NEW_CASE"],
  },
  {
    id: "2",
    name: "Security Team Email",
    type: "email",
    enabled: true,
    config: { 
      smtp_host: "smtp.company.com",
      smtp_port: "587",
      username: "alerts@company.com",
      password: "",
      from_address: "alerts@company.com",
      to_addresses: "security@company.com,admin@company.com"
    },
    status: "connected",
    lastTest: "1 hour ago",
    events: ["CRITICAL", "DAILY_DIGEST"],
  },
  {
    id: "3",
    name: "TheHive Integration",
    type: "thehive",
    enabled: false,
    config: { 
      url: "http://thehive:9000",
      api_key: "",
      organization: "myorg"
    },
    status: "not_configured",
    events: ["CRITICAL", "HIGH"],
  },
  {
    id: "4",
    name: "Custom Webhook",
    type: "webhook",
    enabled: false,
    config: { 
      url: "",
      method: "POST",
      headers: "{\"Content-Type\": \"application/json\"}",
      secret: ""
    },
    status: "not_configured",
    events: ["ALL"],
  },
];

const EVENT_OPTIONS = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "NEW_CASE", "DAILY_DIGEST", "ALL"];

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
    not_configured: { color: "#6b7280", icon: AlertTriangle, label: "Not Configured" },
  };
  const config = configs[status] || configs.not_configured;
  const Icon = config.icon;

  return (
    <div className="flex items-center gap-1.5">
      <Icon className="h-3.5 w-3.5" style={{ color: config.color }} />
      <span className="text-xs" style={{ color: config.color }}>{config.label}</span>
    </div>
  );
}

// ============================================================================
// CONFIG MODAL COMPONENT
// ============================================================================

const CHANNEL_CONFIG_FIELDS: Record<string, { name: string; label: string; type: string; placeholder?: string; secret?: boolean }[]> = {
  slack: [
    { name: "webhook_url", label: "Webhook URL", type: "text", placeholder: "https://hooks.slack.com/services/..." },
    { name: "channel", label: "Channel", type: "text", placeholder: "#security-alerts" },
    { name: "username", label: "Bot Username", type: "text", placeholder: "Poirot Bot" },
    { name: "icon_emoji", label: "Icon Emoji", type: "text", placeholder: ":shield:" },
  ],
  email: [
    { name: "smtp_host", label: "SMTP Host", type: "text", placeholder: "smtp.gmail.com" },
    { name: "smtp_port", label: "SMTP Port", type: "text", placeholder: "587" },
    { name: "username", label: "Username", type: "text", placeholder: "alerts@company.com" },
    { name: "password", label: "Password", type: "password", placeholder: "••••••••", secret: true },
    { name: "from_address", label: "From Address", type: "text", placeholder: "alerts@company.com" },
    { name: "to_addresses", label: "To Addresses (comma separated)", type: "text", placeholder: "security@company.com, admin@company.com" },
  ],
  thehive: [
    { name: "url", label: "TheHive URL", type: "text", placeholder: "http://thehive:9000" },
    { name: "api_key", label: "API Key", type: "password", placeholder: "Your API key", secret: true },
    { name: "organization", label: "Organization", type: "text", placeholder: "myorg" },
  ],
  webhook: [
    { name: "url", label: "Webhook URL", type: "text", placeholder: "https://api.company.com/webhooks" },
    { name: "method", label: "HTTP Method", type: "select" },
    { name: "headers", label: "Headers (JSON)", type: "textarea", placeholder: '{"Content-Type": "application/json"}' },
    { name: "secret", label: "Secret/Signature", type: "password", placeholder: "Optional secret for HMAC", secret: true },
  ],
};

const CHANNEL_ICONS: Record<string, { icon: React.ElementType; color: string; label: string }> = {
  slack: { icon: MessageSquare, color: "#a855f7", label: "Slack" },
  email: { icon: Mail, color: "#3b82f6", label: "Email" },
  thehive: { icon: Shield, color: "#f97316", label: "TheHive" },
  webhook: { icon: Webhook, color: "#22c55e", label: "Webhook" },
};

function NotificationConfigModal({
  channel,
  isOpen,
  onClose,
  onSave,
  onTest,
}: {
  channel: NotificationChannel | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (id: string, config: Record<string, string>, events: string[]) => void;
  onTest: (id: string) => void;
}) {
  const [config, setConfig] = useState<Record<string, string>>({});
  const [events, setEvents] = useState<string[]>([]);
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});

  // Initialize when channel changes
  useState(() => {
    if (channel) {
      setConfig(channel.config);
      setEvents(channel.events);
    }
  });

  if (!isOpen || !channel) return null;

  const { icon: Icon, color, label } = CHANNEL_ICONS[channel.type];
  const fields = CHANNEL_CONFIG_FIELDS[channel.type] || [];

  const toggleEvent = (event: string) => {
    setEvents((prev) =>
      prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]
    );
  };

  const handleSave = () => {
    onSave(channel.id, config, events);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-cyber-panel border border-cyber-border rounded-xl shadow-2xl"
      >
        {/* Header */}
        <div className="p-6 border-b border-cyber-border sticky top-0 bg-cyber-panel/95 backdrop-blur z-10">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl" style={{ backgroundColor: `${color}20` }}>
                <Icon className="h-6 w-6" style={{ color }} />
              </div>
              <div>
                <h2 className="text-xl font-bold">Configure {label}</h2>
                <p className="text-sm text-muted-foreground">{channel.name}</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-cyber-dark transition-colors"
            >
              <XCircle className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Status */}
          <div className="flex items-center justify-between p-4 rounded-lg bg-cyber-dark border border-cyber-border">
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">Status:</span>
              <StatusBadge status={channel.status} />
            </div>
            <button
              onClick={() => onTest(channel.id)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm text-cyber-cyan hover:bg-cyber-cyan/10 transition-colors"
            >
              <TestTube className="h-4 w-4" />
              Test Connection
            </button>
          </div>

          {/* Config Fields */}
          <div className="space-y-4">
            <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
              Configuration
            </h3>
            {fields.map((field) => (
              <div key={field.name}>
                <label className="block text-sm font-medium mb-1.5">{field.label}</label>
                {field.type === "textarea" ? (
                  <textarea
                    value={config[field.name] || ""}
                    onChange={(e) => setConfig({ ...config, [field.name]: e.target.value })}
                    placeholder={field.placeholder}
                    rows={3}
                    className="w-full px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm font-mono focus:outline-none focus:border-cyber-cyan/50 resize-none"
                  />
                ) : field.type === "select" ? (
                  <select
                    value={config[field.name] || "POST"}
                    onChange={(e) => setConfig({ ...config, [field.name]: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50"
                  >
                    <option value="POST">POST</option>
                    <option value="PUT">PUT</option>
                    <option value="PATCH">PATCH</option>
                  </select>
                ) : (
                  <div className="relative">
                    <Input
                      type={field.secret && !showSecrets[field.name] ? "password" : "text"}
                      value={config[field.name] || ""}
                      onChange={(e) => setConfig({ ...config, [field.name]: e.target.value })}
                      placeholder={field.placeholder}
                      className="bg-cyber-dark border-cyber-border pr-10"
                    />
                    {field.secret && (
                      <button
                        onClick={() => setShowSecrets({ ...showSecrets, [field.name]: !showSecrets[field.name] })}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showSecrets[field.name] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Events */}
          <div className="space-y-3">
            <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
              Notify on Events
            </h3>
            <div className="flex flex-wrap gap-2">
              {EVENT_OPTIONS.map((event) => (
                <button
                  key={event}
                  onClick={() => toggleEvent(event)}
                  className={`
                    px-3 py-1.5 rounded-lg text-sm font-medium transition-all
                    ${events.includes(event)
                      ? "bg-cyber-cyan/20 text-cyber-cyan border border-cyber-cyan/40"
                      : "bg-cyber-dark border border-cyber-border text-muted-foreground hover:text-foreground"
                    }
                  `}
                >
                  {event.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-cyber-border sticky bottom-0 bg-cyber-panel/95 backdrop-blur flex justify-between">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() => onTest(channel.id)}
              leftIcon={<TestTube className="h-4 w-4" />}
            >
              Test
            </Button>
            <Button
              onClick={handleSave}
              leftIcon={<Save className="h-4 w-4" />}
            >
              Save Configuration
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

// ============================================================================
// NOTIFICATION CARD COMPONENT
// ============================================================================

function NotificationCard({
  channel,
  onToggle,
  onEdit,
  onDelete,
  onTest,
}: {
  channel: NotificationChannel;
  onToggle: (id: string) => void;
  onEdit: (channel: NotificationChannel) => void;
  onDelete: (id: string) => void;
  onTest: (id: string) => void;
}) {
  const { icon: Icon, color } = CHANNEL_ICONS[channel.type];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`
        relative rounded-xl border bg-cyber-dark overflow-hidden
        ${channel.enabled && channel.status === "connected"
          ? "border-cyber-cyan/30"
          : "border-cyber-border"
        }
        transition-all hover:border-cyber-cyan/40
      `}
    >
      {/* Status bar */}
      <div
        className="absolute left-0 top-0 bottom-0 w-1"
        style={{
          backgroundColor: channel.status === "connected" ? "#22c55e" : channel.status === "error" ? "#ef4444" : "#6b7280",
        }}
      />

      <div className="p-5 pl-6">
        {/* Header */}
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg" style={{ backgroundColor: `${color}20` }}>
              <Icon className="h-5 w-5" style={{ color }} />
            </div>
            <div>
              <h3 className="font-semibold">{channel.name}</h3>
              <StatusBadge status={channel.status} />
            </div>
          </div>
          <Toggle enabled={channel.enabled} onChange={() => onToggle(channel.id)} />
        </div>

        {/* Config Preview */}
        {channel.enabled && (
          <div className="mb-4 space-y-1">
            {Object.entries(channel.config)
              .filter(([key]) => !key.includes("password") && !key.includes("secret"))
              .slice(0, 2)
              .map(([key, value]) => (
                <div key={key} className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground capitalize">{key.replace("_", " ")}:</span>
                  <span className="font-mono text-cyber-cyan truncate max-w-[200px]">{value}</span>
                </div>
              ))}
            {channel.lastTest && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground pt-2 border-t border-cyber-border mt-2">
                <CheckCircle className="h-3 w-3 text-green-400" />
                Last tested: {channel.lastTest}
              </div>
            )}
          </div>
        )}

        {/* Events */}
        <div className="flex flex-wrap gap-1.5 mb-4">
          {channel.events.map((event) => (
            <Badge key={event} variant="outline" className="text-[10px]">
              {event.replace("_", " ")}
            </Badge>
          ))}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-cyber-border">
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onEdit(channel)}
              leftIcon={<Edit3 className="h-3.5 w-3.5" />}
            >
              Configure
            </Button>
            {channel.enabled && (
              <button
                onClick={() => onTest(channel.id)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs text-cyber-cyan hover:bg-cyber-cyan/10 transition-colors"
              >
                <TestTube className="h-3.5 w-3.5" />
                Test
              </button>
            )}
          </div>
          <button
            onClick={() => onDelete(channel.id)}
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
// ADD CHANNEL MODAL
// ============================================================================

function AddChannelModal({
  isOpen,
  onClose,
  onAdd,
}: {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (type: string, name: string) => void;
}) {
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [name, setName] = useState("");

  if (!isOpen) return null;

  const handleAdd = () => {
    if (selectedType && name) {
      onAdd(selectedType, name);
      onClose();
      setSelectedType(null);
      setName("");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-lg bg-cyber-panel border border-cyber-border rounded-xl"
      >
        <div className="p-6 border-b border-cyber-border">
          <h2 className="text-xl font-bold">Add Notification Channel</h2>
          <p className="text-sm text-muted-foreground">Choose the type of channel to add</p>
        </div>

        <div className="p-6 space-y-4">
          {/* Channel Type Selection */}
          <div className="grid grid-cols-2 gap-3">
            {Object.entries(CHANNEL_ICONS).map(([type, config]) => (
              <button
                key={type}
                onClick={() => setSelectedType(type)}
                className={`
                  p-4 rounded-xl border-2 text-left transition-all
                  ${selectedType === type
                    ? "border-cyber-cyan bg-cyber-cyan/5"
                    : "border-cyber-border hover:border-cyber-cyan/30"
                  }
                `}
              >
                <config.icon className="h-6 w-6 mb-2" style={{ color: config.color }} />
                <div className="font-medium">{config.label}</div>
              </button>
            ))}
          </div>

          {/* Name Input */}
          <div>
            <label className="block text-sm font-medium mb-1.5">Channel Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Security Team Slack"
              className="bg-cyber-dark border-cyber-border"
            />
          </div>
        </div>

        <div className="p-6 border-t border-cyber-border flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleAdd} disabled={!selectedType || !name}>
            Add Channel
          </Button>
        </div>
      </motion.div>
    </div>
  );
}

// ============================================================================
// MAIN PAGE - NOTIFICATIONS ONLY
// ============================================================================

export default function SettingsNotificationsPage() {
  const [channels, setChannels] = useState<NotificationChannel[]>(MOCK_CHANNELS);
  const [editingChannel, setEditingChannel] = useState<NotificationChannel | null>(null);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const handleToggle = (id: string) => {
    setChannels((prev) =>
      prev.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c))
    );
  };

  const handleEdit = (channel: NotificationChannel) => {
    setEditingChannel(channel);
    setIsConfigModalOpen(true);
  };

  const handleSave = (id: string, config: Record<string, string>, events: string[]) => {
    setChannels((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, config, events, status: "connected" as const, lastTest: "Just now" }
          : c
      )
    );
    toast.success("Configuration saved");
  };

  const handleTest = (id: string) => {
    toast.success("Test notification sent");
    setChannels((prev) =>
      prev.map((c) => (c.id === id ? { ...c, lastTest: "Just now", status: "connected" as const } : c))
    );
  };

  const handleDelete = (id: string) => {
    setChannels((prev) => prev.filter((c) => c.id !== id));
    toast.success("Channel deleted");
  };

  const handleAdd = (type: string, name: string) => {
    const newChannel: NotificationChannel = {
      id: Math.random().toString(36).substr(2, 9),
      name,
      type: type as any,
      enabled: false,
      config: {},
      status: "not_configured",
      events: ["CRITICAL"],
    };
    setChannels((prev) => [...prev, newChannel]);
    toast.success("Channel added. Configure it to enable.");
    // Auto-open config
    setEditingChannel(newChannel);
    setIsConfigModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-cyber-black p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8"
        >
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-cyber-cyan mb-1">Notifications</h1>
              <p className="text-muted-foreground">
                Configure how and where you receive alerts
              </p>
            </div>
            <Button onClick={() => setIsAddModalOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
              Add Channel
            </Button>
          </div>
        </motion.div>

        {/* Channels Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {channels.map((channel) => (
            <NotificationCard
              key={channel.id}
              channel={channel}
              onToggle={handleToggle}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onTest={handleTest}
            />
          ))}
        </div>

        {/* Empty State */}
        {channels.length === 0 && (
          <div className="text-center py-16">
            <Bell className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-30" />
            <p className="text-muted-foreground">No notification channels configured</p>
            <Button className="mt-4" onClick={() => setIsAddModalOpen(true)}>
              Add your first channel
            </Button>
          </div>
        )}
      </div>

      {/* Modals */}
      <AnimatePresence>
        {isConfigModalOpen && (
          <NotificationConfigModal
            channel={editingChannel}
            isOpen={isConfigModalOpen}
            onClose={() => {
              setIsConfigModalOpen(false);
              setEditingChannel(null);
            }}
            onSave={handleSave}
            onTest={handleTest}
          />
        )}
      </AnimatePresence>

      <AddChannelModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAdd={handleAdd}
      />
    </div>
  );
}
