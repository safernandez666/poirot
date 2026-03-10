"use client";

import { useState, useCallback } from "react";
import { motion } from "framer-motion";
import { 
  useNotifications, 
  useNotificationsStatus, 
  updateNotificationChannel 
} from "@/hooks/use-api";
import type { NotificationChannel } from "@/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Bell,
  MessageSquare,
  Mail,
  Briefcase,
  MessageCircle,
  Webhook,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Send,
  Settings,
  Loader2,
  ExternalLink
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import Link from "next/link";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ChannelConfig {
  key: string;
  name: string;
  icon: React.ElementType;
  color: string;
}

const CHANNELS: ChannelConfig[] = [
  { key: "slack", name: "Slack", icon: MessageSquare, color: "text-purple-400" },
  { key: "smtp", name: "Email (SMTP)", icon: Mail, color: "text-blue-400" },
  { key: "thehive", name: "TheHive", icon: Briefcase, color: "text-orange-400" },
  { key: "teams", name: "Microsoft Teams", icon: MessageCircle, color: "text-cyan-400" },
  { key: "webhook", name: "Webhook", icon: Webhook, color: "text-green-400" },
  { key: "pagerduty", name: "PagerDuty", icon: AlertTriangle, color: "text-red-400" },
];

interface ChannelStatus {
  status: string;
  enabled: boolean;
  message?: string;
}

// ─── Channel Card Component ───────────────────────────────────────────────────

interface ChannelCardProps {
  config: ChannelConfig;
  status?: ChannelStatus;
  channelData?: NotificationChannel;
  loading?: boolean;
  onToggle: (key: string, enabled: boolean) => void;
  toggling?: boolean;
}

function ChannelCard({ config, status, channelData, loading, onToggle, toggling }: ChannelCardProps) {
  const [testing, setTesting] = useState(false);
  const Icon = config.icon;

  const handleTest = useCallback(async () => {
    if (!channelData) return;
    setTesting(true);
    try {
      const { testNotificationChannel } = await import("@/hooks/use-api");
      await testNotificationChannel(config.key, channelData);
      toast.success(`${config.name} test notification sent!`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Test failed");
    } finally {
      setTesting(false);
    }
  }, [config.key, config.name, channelData]);

  const handleToggle = () => {
    if (toggling) return;
    onToggle(config.key, !status?.enabled);
  };

  if (loading) {
    return <Skeleton className="h-48 rounded-xl" />;
  }

  const isConnected = status?.status === "connected";
  const isError = status?.status === "error";
  const isDisabled = !status?.enabled;
  const isNotConfigured = status?.status === "not_configured";

  const statusBadge = () => {
    if (isDisabled) return <Badge variant="outline" className="bg-gray-500/10 text-gray-400 border-gray-500/20">Disabled</Badge>;
    if (isError) return <Badge variant="outline" className="bg-red-500/10 text-red-400 border-red-500/20">Error</Badge>;
    if (isNotConfigured) return <Badge variant="outline" className="bg-yellow-500/10 text-yellow-400 border-yellow-500/20">Not Configured</Badge>;
    if (isConnected) return <Badge variant="outline" className="bg-green-500/10 text-green-400 border-green-500/20">Connected</Badge>;
    return <Badge variant="outline" className="bg-gray-500/10 text-gray-400">Unknown</Badge>;
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <Card className={cn(
        "bg-cyber-dark border-cyber-border h-full",
        isDisabled && "opacity-70"
      )}>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className={cn("p-2.5 rounded-xl bg-cyber-panel", config.color)}>
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base font-semibold">{config.name}</CardTitle>
                <div className="mt-1">{statusBadge()}</div>
              </div>
            </div>
            <Switch 
              checked={status?.enabled ?? false} 
              onCheckedChange={handleToggle}
              disabled={toggling || isNotConfigured}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Status message */}
          {status?.message && (
            <p className={cn(
              "text-xs",
              isError ? "text-red-400" : "text-muted-foreground"
            )}>
              {status.message}
            </p>
          )}

          {/* Config summary */}
          <div className="p-2.5 rounded-lg bg-cyber-panel/50 border border-cyber-border/50">
            <p className="text-xs text-muted-foreground">
              {isNotConfigured 
                ? "Not configured. Click Configure to set up this channel in Settings."
                : isDisabled 
                  ? "Channel is disabled. Enable to receive notifications."
                  : `Channel is active and ready to send notifications.`
              }
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleTest}
              disabled={testing || isDisabled || isNotConfigured}
              className={cn(
                "flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                testing || isDisabled || isNotConfigured
                  ? "bg-cyber-panel text-muted-foreground cursor-not-allowed"
                  : "bg-cyber-cyan/10 border border-cyber-cyan/20 text-cyber-cyan hover:bg-cyber-cyan/20"
              )}
            >
              {testing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {testing ? "Sending..." : "Test"}
            </button>
            
            <Link
              href="/settings"
              className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-cyber-panel border border-cyber-border text-muted-foreground text-sm font-medium hover:text-foreground hover:border-cyber-cyan/30 transition-colors"
            >
              <Settings className="h-4 w-4" />
              Configure
              <ExternalLink className="h-3 w-3 opacity-50" />
            </Link>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ─── Main Page Component ─────────────────────────────────────────────────────

export default function NotificationsPage() {
  const { data: channelsData, loading: channelsLoading } = useNotifications();
  const { data: statusData, loading: statusLoading, refetch: refetchStatus } = useNotificationsStatus();
  const [togglingChannel, setTogglingChannel] = useState<string | null>(null);

  const loading = channelsLoading || statusLoading;

  // Map channel data with status
  const channelsWithStatus = CHANNELS.map(channel => {
    const status = statusData?.channels?.[channel.key];
    const channelData = channelsData?.channels?.[channel.key];
    return {
      config: channel,
      status,
      channelData,
    };
  });

  const handleToggle = useCallback(async (key: string, enabled: boolean) => {
    const channelData = channelsData?.channels?.[key];
    if (!channelData) {
      toast.error("Channel configuration not found");
      return;
    }

    setTogglingChannel(key);
    try {
      // Update the channel with new enabled state
      const updatedConfig = { ...channelData, enabled };
      await updateNotificationChannel(key, updatedConfig);
      toast.success(`${CHANNELS.find(c => c.key === key)?.name} ${enabled ? "enabled" : "disabled"}`);
      refetchStatus();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to update channel");
    } finally {
      setTogglingChannel(null);
    }
  }, [channelsData, refetchStatus]);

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
            Manage notification channels and test connectivity
          </p>
        </div>
        <button
          onClick={refetchStatus}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 rounded-lg border border-cyber-border text-muted-foreground text-sm font-medium hover:text-foreground hover:border-cyber-cyan/30 transition-colors"
        >
          <CheckCircle2 className="h-4 w-4" />
          Refresh Status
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
            <div className="w-2 h-2 rounded-full bg-red-500" />
            <span className="text-sm text-muted-foreground">
              {Object.values(statusData.channels).filter(c => c.status === "error").length} errors
            </span>
          </div>
        </div>
      )}

      {/* Channel Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {loading
          ? CHANNELS.map((_, i) => <Skeleton key={i} className="h-48 rounded-xl" />)
          : channelsWithStatus.map(({ config, status, channelData }) => (
              <ChannelCard
                key={config.key}
                config={config}
                status={status}
                channelData={channelData}
                onToggle={handleToggle}
                toggling={togglingChannel === config.key}
              />
            ))}
      </div>

      {/* Help text */}
      <div className="p-4 rounded-xl bg-cyber-panel/50 border border-cyber-border/50">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">Quick overview:</strong> This page shows the status of all notification channels. 
          Use the toggles to quickly enable/disable channels, or click{" "}
          <strong className="text-foreground">Configure</strong> to set up API keys, webhooks, and other settings in the{" "}
          <Link href="/settings" className="text-cyber-cyan hover:underline">
            Settings page
          </Link>
          . Test buttons send a sample notification to verify connectivity.
        </p>
      </div>
    </div>
  );
}
