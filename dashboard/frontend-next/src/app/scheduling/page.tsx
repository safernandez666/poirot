"use client";

import { useState, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useSchedulerJobs, useSources } from "@/hooks/use-api";
import { getValidToken } from "@/lib/keycloak";
import type { SchedulerJob } from "@/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CalendarClock,
  Plus,
  Clock,
  Calendar,
  Database,
  Pencil,
  Trash2,
  X,
  Loader2,
  ChevronRight,
  AlertCircle,
  CheckCircle,
  ArrowLeft,
  ArrowRight,
  Save,
  Play,
} from "lucide-react";
import { toast } from "sonner";
import { cn, formatRelativeTime } from "@/lib/utils";
import { useAuth } from "@/components/auth-provider";

// ─── Types ────────────────────────────────────────────────────────────────────

type Step = 1 | 2 | 3;
type ScheduleType = "interval" | "cron";

// ─── Format Helpers ───────────────────────────────────────────────────────────

function formatSchedule(job: SchedulerJob): string {
  if (job.schedule_type === "interval" && job.interval_hours) {
    if (job.interval_hours < 1) {
      return `Every ${Math.round(job.interval_hours * 60)} minutes`;
    }
    if (job.interval_hours === 1) {
      return "Every hour";
    }
    return `Every ${job.interval_hours} hours`;
  }
  if (job.schedule_type === "cron" && job.cron_expression) {
    return job.cron_expression;
  }
  return "Unknown schedule";
}

function getSchedulePreview(type: ScheduleType, value: string, cronDay?: string, cronHour?: string): string {
  if (type === "interval") {
    const hours = parseFloat(value);
    if (isNaN(hours)) return "Invalid interval";
    if (hours < 1) return `Every ${Math.round(hours * 60)} minutes`;
    if (hours === 1) return "Every hour";
    return `Every ${hours} hours`;
  }
  // For cron using day/hour selectors
  if (cronDay !== undefined && cronHour !== undefined) {
    const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const dayName = days[parseInt(cronDay)] || "Sunday";
    return `Every ${dayName} at ${cronHour.padStart(2, "0")}:00`;
  }
  return `Cron: ${value}`;
}

const INTERVAL_OPTIONS = [
  { value: "1", label: "Every 1 hour" },
  { value: "2", label: "Every 2 hours" },
  { value: "6", label: "Every 6 hours" },
  { value: "12", label: "Every 12 hours" },
  { value: "24", label: "Every 24 hours (daily)" },
];

const DAYS_OF_WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// ─── Job Card Component ───────────────────────────────────────────────────────

interface JobCardProps {
  job: SchedulerJob;
  onEdit: (job: SchedulerJob) => void;
  onDelete: (id: string) => void;
  onToggle: (id: string, enabled: boolean) => void;
  isAdmin: boolean;
  isUpdating: boolean;
}

function JobCard({ job, onEdit, onDelete, onToggle, isAdmin, isUpdating }: JobCardProps) {
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const handleDelete = () => {
    if (deleteConfirm) {
      onDelete(job.id);
      setDeleteConfirm(false);
    } else {
      setDeleteConfirm(true);
      setTimeout(() => setDeleteConfirm(false), 3000);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
    >
      <Card className={cn(
        "bg-cyber-dark border-cyber-border",
        !job.enabled && "opacity-60"
      )}>
        <CardContent className="p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <h3 className="font-semibold truncate">{job.name}</h3>
                <Badge 
                  variant="outline" 
                  className={cn(
                    "text-[10px]",
                    job.schedule_type === "interval" 
                      ? "bg-blue-500/10 text-blue-400 border-blue-500/20"
                      : "bg-purple-500/10 text-purple-400 border-purple-500/20"
                  )}
                >
                  {job.schedule_type === "interval" ? "Interval" : "Cron"}
                </Badge>
                {!job.enabled && (
                  <Badge variant="outline" className="text-[10px] bg-gray-500/10 text-gray-400">
                    Disabled
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                {job.schedule_type === "interval" ? (
                  <Clock className="h-3.5 w-3.5" />
                ) : (
                  <Calendar className="h-3.5 w-3.5" />
                )}
                {formatSchedule(job)}
              </div>

              {job.sources.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap mb-2">
                  <Database className="h-3.5 w-3.5 text-muted-foreground" />
                  {job.sources.map(source => (
                    <Badge 
                      key={source} 
                      variant="outline" 
                      className="text-[10px] bg-cyber-panel"
                    >
                      {source}
                    </Badge>
                  ))}
                </div>
              )}

              {job.next_run && (
                <p className="text-xs text-cyber-cyan">
                  Next run: {formatRelativeTime(job.next_run)}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Switch
                checked={job.enabled}
                onCheckedChange={(checked) => onToggle(job.id, checked)}
                disabled={isUpdating || !isAdmin}
              />
              {isAdmin && (
                <>
                  <button
                    onClick={() => onEdit(job)}
                    disabled={isUpdating}
                    className="p-2 rounded-lg bg-cyber-panel border border-cyber-border text-muted-foreground hover:text-foreground hover:border-cyber-cyan/30 transition-colors"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={handleDelete}
                    disabled={isUpdating}
                    className={cn(
                      "p-2 rounded-lg border transition-colors",
                      deleteConfirm
                        ? "bg-red-500/20 border-red-500/30 text-red-400"
                        : "bg-cyber-panel border-cyber-border text-muted-foreground hover:text-red-400 hover:border-red-500/30"
                    )}
                  >
                    {deleteConfirm ? <AlertCircle className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                  </button>
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ─── 3-Step Wizard Modal ──────────────────────────────────────────────────────

interface JobModalProps {
  job?: SchedulerJob | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (job: Partial<SchedulerJob>) => void;
  sources: string[];
  loading: boolean;
}

function JobModal({ job, isOpen, onClose, onSave, sources, loading }: JobModalProps) {
  const isEditing = !!job;
  const [step, setStep] = useState<Step>(isEditing ? 2 : 1);
  
  // Step 1: Schedule Type
  const [scheduleType, setScheduleType] = useState<ScheduleType>(job?.schedule_type || "interval");
  
  // Step 2: Configure
  const [name, setName] = useState(job?.name || "");
  const [intervalHours, setIntervalHours] = useState(job?.interval_hours?.toString() || "6");
  const [cronDay, setCronDay] = useState("1");
  const [cronHour, setCronHour] = useState("9");
  const [selectedSources, setSelectedSources] = useState<string[]>(job?.sources || []);

  const preview = useMemo(() => {
    if (scheduleType === "interval") {
      return getSchedulePreview("interval", intervalHours);
    }
    return getSchedulePreview("cron", "", cronDay, cronHour);
  }, [scheduleType, intervalHours, cronDay, cronHour]);

  const cronExpression = useMemo(() => {
    return `0 ${cronHour} * * ${cronDay}`;
  }, [cronHour, cronDay]);

  function reset() {
    setStep(isEditing ? 2 : 1);
    setScheduleType(job?.schedule_type || "interval");
    setName(job?.name || "");
    setIntervalHours(job?.interval_hours?.toString() || "6");
    setCronDay("1");
    setCronHour("9");
    setSelectedSources(job?.sources || []);
  }

  function handleClose() {
    reset();
    onClose();
  }

  function handleNext() {
    if (step === 1) setStep(2);
    else if (step === 2 && name.trim() && selectedSources.length > 0) setStep(3);
  }

  function handleBack() {
    if (step === 2 && !isEditing) setStep(1);
    else if (step === 3) setStep(2);
  }

  function handleSubmit() {
    const data: Partial<SchedulerJob> = {
      name: name.trim(),
      schedule_type: scheduleType,
      sources: selectedSources,
    };
    if (scheduleType === "interval") {
      data.interval_hours = parseFloat(intervalHours);
    } else {
      data.cron_expression = cronExpression;
    }
    onSave(data);
  }

  const toggleSource = (source: string) => {
    setSelectedSources(prev => 
      prev.includes(source) 
        ? prev.filter(s => s !== source)
        : [...prev, source]
    );
  };

  const canProceedStep2 = name.trim().length > 0 && selectedSources.length > 0;

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent className="sm:max-w-2xl bg-cyber-panel border-cyber-border p-0 gap-0">
        {/* Header */}
        <DialogHeader className="p-6 pb-4 border-b border-cyber-border">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-cyber-cyan/10">
              {isEditing ? <Pencil className="h-5 w-5 text-cyber-cyan" /> : <CalendarClock className="h-5 w-5 text-cyber-cyan" />}
            </div>
            <div>
              <DialogTitle className="text-xl font-bold">
                {isEditing ? "Edit Schedule" : "New Schedule"}
              </DialogTitle>
              <p className="text-sm text-muted-foreground mt-0.5">
                {isEditing 
                  ? `${job?.name}` 
                  : `Step ${step} of 3 — ${step === 1 ? "Schedule type" : step === 2 ? "Configure" : "Review & Confirm"}`
                }
              </p>
            </div>
          </div>
          
          {/* Step indicator */}
          {!isEditing && (
            <div className="flex items-center justify-center gap-2 mt-4">
              {[1, 2, 3].map((s) => (
                <div key={s} className="flex items-center gap-2">
                  <div className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-colors",
                    step === s ? "bg-cyber-cyan text-cyber-dark" : 
                    step > s ? "bg-cyber-cyan/20 text-cyber-cyan" : "bg-cyber-border text-muted-foreground"
                  )}>
                    {step > s ? <CheckCircle className="h-4 w-4" /> : s}
                  </div>
                  {s < 3 && <div className={cn("w-12 h-0.5 transition-colors", step > s ? "bg-cyber-cyan" : "bg-cyber-border")} />}
                </div>
              ))}
            </div>
          )}
        </DialogHeader>

        {/* Content */}
        <div className="p-6 min-h-[350px] max-h-[55vh] overflow-y-auto">
          <AnimatePresence mode="wait">
            {/* Step 1: Schedule Type */}
            {step === 1 && !isEditing && (
              <motion.div 
                key="step1" 
                initial={{ opacity: 0, x: -20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }}
                className="space-y-4"
              >
                <p className="text-sm text-muted-foreground">Choose how often you want the scan to run:</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Interval Option */}
                  <button
                    onClick={() => setScheduleType("interval")}
                    className={cn(
                      "p-6 rounded-xl border-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyber-cyan",
                      scheduleType === "interval"
                        ? "border-cyber-cyan bg-cyber-cyan/5 shadow-[0_0_20px_rgba(0,240,255,0.1)]"
                        : "border-cyber-border hover:border-cyber-cyan/40 hover:bg-cyber-dark/50"
                    )}
                  >
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-4 bg-blue-500/10">
                      <Clock className="h-6 w-6 text-blue-400" />
                    </div>
                    <h3 className="font-semibold text-lg mb-2">Interval</h3>
                    <p className="text-sm text-muted-foreground">
                      Run scans at regular intervals (every X hours). Good for continuous monitoring.
                    </p>
                  </button>

                  {/* Cron Option */}
                  <button
                    onClick={() => setScheduleType("cron")}
                    className={cn(
                      "p-6 rounded-xl border-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyber-cyan",
                      scheduleType === "cron"
                        ? "border-cyber-cyan bg-cyber-cyan/5 shadow-[0_0_20px_rgba(0,240,255,0.1)]"
                        : "border-cyber-border hover:border-cyber-cyan/40 hover:bg-cyber-dark/50"
                    )}
                  >
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-4 bg-purple-500/10">
                      <Calendar className="h-6 w-6 text-purple-400" />
                    </div>
                    <h3 className="font-semibold text-lg mb-2">Cron</h3>
                    <p className="text-sm text-muted-foreground">
                      Run scans at specific times (e.g., every Monday at 9 AM). Good for scheduled maintenance windows.
                    </p>
                  </button>
                </div>
              </motion.div>
            )}

            {/* Step 2: Configure */}
            {(step === 2 || isEditing) && (
              <motion.div 
                key="step2" 
                initial={{ opacity: 0, x: 20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }}
                className="space-y-5"
              >
                {/* Schedule Type Badge */}
                {!isEditing && (
                  <div className="flex items-center gap-3 p-3 rounded-lg bg-cyber-dark/50 border border-cyber-border">
                    <div className={cn(
                      "w-8 h-8 rounded-lg flex items-center justify-center",
                      scheduleType === "interval" ? "bg-blue-500/10" : "bg-purple-500/10"
                    )}>
                      {scheduleType === "interval" ? <Clock className="h-4 w-4 text-blue-400" /> : <Calendar className="h-4 w-4 text-purple-400" />}
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Schedule Type</p>
                      <p className="font-semibold text-sm capitalize">{scheduleType}</p>
                    </div>
                  </div>
                )}

                {/* Job Name */}
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-muted-foreground">
                    Schedule Name <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Daily Security Scan"
                    className="w-full px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50"
                  />
                </div>

                {/* Schedule Configuration */}
                {scheduleType === "interval" ? (
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-muted-foreground">
                      Scan Frequency
                    </label>
                    <select
                      value={intervalHours}
                      onChange={(e) => setIntervalHours(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50"
                    >
                      {INTERVAL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-muted-foreground">
                      Schedule
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-muted-foreground block mb-1">Day of week</label>
                        <select
                          value={cronDay}
                          onChange={(e) => setCronDay(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50"
                        >
                          {DAYS_OF_WEEK.map((d, i) => (
                            <option key={i} value={String(i)}>{d}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground block mb-1">Hour (24h)</label>
                        <select
                          value={cronHour}
                          onChange={(e) => setCronHour(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50"
                        >
                          {Array.from({ length: 24 }, (_, i) => (
                            <option key={i} value={String(i)}>{String(i).padStart(2, "0")}:00</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Preview */}
                <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
                  <p className="text-xs text-muted-foreground">Preview</p>
                  <p className="text-sm font-medium text-cyber-cyan">{preview}</p>
                </div>

                {/* Sources */}
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-muted-foreground">
                    Sources to Scan <span className="text-red-400">*</span>
                  </label>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto p-2 rounded-lg bg-cyber-dark border border-cyber-border">
                    {sources.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-2">No sources configured</p>
                    ) : (
                      sources.map(source => (
                        <label key={source} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedSources.includes(source)}
                            onChange={() => toggleSource(source)}
                            className="rounded border-cyber-border bg-cyber-panel text-cyber-cyan focus:ring-cyber-cyan"
                          />
                          <span className="text-sm">{source}</span>
                        </label>
                      ))
                    )}
                  </div>
                  {selectedSources.length === 0 && (
                    <p className="text-xs text-amber-400">Select at least one source</p>
                  )}
                </div>
              </motion.div>
            )}

            {/* Step 3: Review & Confirm */}
            {step === 3 && !isEditing && (
              <motion.div 
                key="step3" 
                initial={{ opacity: 0, x: 20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }}
                className="space-y-5"
              >
                {/* Summary Card */}
                <div className="p-5 rounded-xl border border-cyber-border bg-cyber-dark/50 space-y-4">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-400" />
                    Schedule Summary
                  </h3>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs text-muted-foreground">Name</p>
                      <p className="text-sm font-medium">{name}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Type</p>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] mt-1",
                          scheduleType === "interval"
                            ? "bg-blue-500/10 text-blue-400 border-blue-500/20"
                            : "bg-purple-500/10 text-purple-400 border-purple-500/20"
                        )}
                      >
                        {scheduleType === "interval" ? "Interval" : "Cron"}
                      </Badge>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Schedule</p>
                      <p className="text-sm font-medium text-cyber-cyan">{preview}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Sources</p>
                      <p className="text-sm font-medium">{selectedSources.length} selected</p>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Selected Sources</p>
                    <div className="flex flex-wrap gap-1">
                      {selectedSources.map(source => (
                        <Badge key={source} variant="outline" className="text-[10px] bg-cyber-panel">
                          {source}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                <p className="text-sm text-muted-foreground text-center">
                  Review your schedule above. Click Create to save it.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-cyber-border bg-cyber-dark/50 flex gap-3">
          {(step > 1 || isEditing) && (
            <Button variant="secondary" onClick={handleBack} leftIcon={<ArrowLeft className="h-4 w-4" />}>
              Back
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="secondary" onClick={handleClose}>
            Cancel
          </Button>
          {isEditing || step < 3 ? (
            <Button 
              onClick={handleNext}
              disabled={step === 2 && !canProceedStep2}
              leftIcon={<ArrowRight className="h-4 w-4" />}
            >
              {isEditing ? "Review" : "Next"}
            </Button>
          ) : (
            <Button
              onClick={handleSubmit}
              disabled={loading || !canProceedStep2}
              leftIcon={loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            >
              {loading ? "Creating..." : "Create Schedule"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main Page Component ─────────────────────────────────────────────────────

export default function SchedulingPage() {
  const { data: jobsData, loading: jobsLoading, refetch: refetchJobs } = useSchedulerJobs();
  const { data: sourcesData, loading: sourcesLoading } = useSources();
  const { isAdmin } = useAuth();
  
  const [modalOpen, setModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<SchedulerJob | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const jobs = jobsData?.jobs || [];
  const sources = sourcesData?.sources?.map(s => s.name) || [];
  const loading = jobsLoading || sourcesLoading;

  const handleCreate = () => {
    setEditingJob(null);
    setModalOpen(true);
  };

  const handleEdit = (job: SchedulerJob) => {
    setEditingJob(job);
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    setModalOpen(false);
    setEditingJob(null);
  };

  const handleSave = useCallback(async (jobData: Partial<SchedulerJob>) => {
    setIsSaving(true);
    try {
      const token = await getValidToken();
      const headers: Record<string, string> = { 
        "Content-Type": "application/json"
      };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const url = editingJob 
        ? `/api/scheduler/jobs/${editingJob.id}`
        : `/api/scheduler/jobs`;
      
      const res = await fetch(url, {
        method: editingJob ? "PUT" : "POST",
        headers,
        body: JSON.stringify(jobData),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");

      toast.success(editingJob ? "Schedule updated!" : "Schedule created!");
      handleCloseModal();
      refetchJobs();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setIsSaving(false);
    }
  }, [editingJob, refetchJobs]);

  const handleDelete = useCallback(async (id: string) => {
    try {
      const token = await getValidToken();
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/scheduler/jobs/${id}`, {
        method: "DELETE",
        headers,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete");

      toast.success("Schedule deleted!");
      refetchJobs();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to delete");
    }
  }, [refetchJobs]);

  const handleToggle = useCallback(async (id: string, enabled: boolean) => {
    try {
      const token = await getValidToken();
      const headers: Record<string, string> = { 
        "Content-Type": "application/json"
      };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/scheduler/jobs/${id}`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ enabled }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update");

      toast.success(enabled ? "Schedule enabled!" : "Schedule disabled!");
      refetchJobs();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to update");
    }
  }, [refetchJobs]);

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <CalendarClock className="h-6 w-6 text-cyber-cyan" />
            Scan Scheduling
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Automate recurring security scans
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={handleCreate}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyber-cyan/10 border border-cyber-cyan/30 text-cyber-cyan text-sm font-medium hover:bg-cyber-cyan/20 transition-colors"
          >
            <Plus className="h-4 w-4" />
            New Schedule
          </button>
        )}
      </div>

      {/* Jobs List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <CalendarClock className="h-16 w-16 mb-4 opacity-20" />
          <p className="text-sm mb-2">No scheduled scans</p>
          <p className="text-xs">Create one to automate your security scanning</p>
          {isAdmin && (
            <button
              onClick={handleCreate}
              className="mt-4 flex items-center gap-2 px-4 py-2 rounded-lg bg-cyber-cyan/10 border border-cyber-cyan/30 text-cyber-cyan text-sm font-medium hover:bg-cyber-cyan/20 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Create Schedule
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <AnimatePresence mode="popLayout">
            {jobs.map(job => (
              <JobCard
                key={job.id}
                job={job}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onToggle={handleToggle}
                isAdmin={isAdmin}
                isUpdating={isSaving}
              />
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Modal */}
      <AnimatePresence>
        {modalOpen && (
          <JobModal
            job={editingJob}
            isOpen={modalOpen}
            onClose={handleCloseModal}
            onSave={handleSave}
            sources={sources}
            loading={isSaving}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
