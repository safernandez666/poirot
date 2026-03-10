"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  useOllamaConfig,
  updateOllamaConfig,
  fetchOllamaModels,
  useAiStatus,
  updateAiConfig,
  testOpenRouter,
  useKeycloakRealm,
  updateKeycloakRealm,
} from "@/hooks/use-api";
import type { OllamaConfig } from "@/types";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Globe,
  Save,
  Loader2,
  Plug,
  Bot,
  Shield,
  ChevronDown,
  ChevronUp,
  XCircle,
  CheckCircle,
  AlertTriangle,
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

// ============================================================================
// EXPANDABLE INTEGRATION CARD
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
// MAIN PAGE
// ============================================================================

type Tab = "integrations" | "security";
const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: "integrations",  label: "Integrations",  icon: Plug },
  { id: "security",      label: "Security",      icon: Shield },
];

export default function SettingsPage() {
  const { isAdmin } = useAuth();
  const { data: ollamaData, loading: ollamaLoading } = useOllamaConfig();

  const hasLoaded = useRef(false);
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
  const [openrouterModel, setOpenrouterModel] = useState("openrouter/free");
  const [savingAiConfig, setSavingAiConfig]   = useState(false);
  const [testingOpenRouter, setTestingOpenRouter] = useState(false);
  const [openrouterStatus, setOpenrouterStatus] = useState<{ status: string; message?: string } | undefined>(undefined);

  useEffect(() => {
    if (ollamaData) {
      hasLoaded.current = true;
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

  // ── Skeleton ───────────────────────────────────────────────────────────────
  if (ollamaLoading && !hasLoaded.current) {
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
        <p className="text-muted-foreground text-sm mt-1">Configure integrations and security</p>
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
                      <Input type="text" placeholder="openrouter/free" value={openrouterModel}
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

    </div>
  );
}
