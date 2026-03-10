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
import {
  CalendarClock,
  Plus,
  Clock,
  Calendar,
  Database,
  Play,
  Pause,
  Pencil,
  Trash2,
  X,
  Loader2,
  ChevronRight,
  AlertCircle
} from "lucide-react";
import { toast } from "sonner";
import { cn, formatRelativeTime } from "@/lib/utils";
import { useAuth } from "@/components/auth-provider";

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
    // Simple cron display - could be enhanced with a parser
    return job.cron_expression;
  }
  return "Unknown schedule";
}

function getSchedulePreview(type: "cron" | "interval", value: string): string {
  if (type === "interval") {
    const hours = parseFloat(value);
    if (isNaN(hours)) return "Invalid interval";
    if (hours < 1) return `Every ${Math.round(hours * 60)} minutes`;
    if (hours === 1) return "Every hour";
    return `Every ${hours} hours`;
  }
  // Basic cron preview
  const parts = value.split(" ");
  if (parts.length !== 5) return "Invalid cron expression";
  const [min, hour, day, month, weekday] = parts;
  if (min === "0" && hour === "0" && day === "*" && month === "*" && weekday === "*") {
    return "Daily at midnight";
  }
  if (min === "0" && hour !== "*" && day === "*" && month === "*" && weekday === "*") {
    return `Daily at ${hour.padStart(2, "0")}:00`;
  }
  if (min === "0" && hour !== "*" && day === "*" && month === "*" && weekday === "0") {
    return `Every Sunday at ${hour.padStart(2, "0")}:00`;
  }
  return `Cron: ${value}`;
}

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

// ─── Create/Edit Modal ────────────────────────────────────────────────────────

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
  const [name, setName] = useState(job?.name || "");
  const [scheduleType, setScheduleType] = useState<"interval" | "cron">(job?.schedule_type || "interval");
  const [intervalHours, setIntervalHours] = useState(job?.interval_hours?.toString() || "6");
  const [cronExpression, setCronExpression] = useState(job?.cron_expression || "0 9 * * 1");
  const [selectedSources, setSelectedSources] = useState<string[]>(job?.sources || []);

  const preview = useMemo(() => {
    if (scheduleType === "interval") {
      return getSchedulePreview("interval", intervalHours);
    }
    return getSchedulePreview("cron", cronExpression);
  }, [scheduleType, intervalHours, cronExpression]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const data: Partial<SchedulerJob> = {
      name,
      schedule_type: scheduleType,
      sources: selectedSources,
    };
    if (scheduleType === "interval") {
      data.interval_hours = parseFloat(intervalHours);
    } else {
      data.cron_expression = cronExpression;
    }
    onSave(data);
  };

  const toggleSource = (source: string) => {
    setSelectedSources(prev => 
      prev.includes(source) 
        ? prev.filter(s => s !== source)
        : [...prev, source]
    );
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        className="w-full max-w-md bg-cyber-panel border border-cyber-border rounded-xl overflow-hidden shadow-2xl"
      >
        <div className="p-5 border-b border-cyber-border flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {isEditing ? "Edit Schedule" : "New Schedule"}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-cyber-dark rounded-lg transition-colors text-muted-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Name */}
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1.5">
              Schedule Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Daily Security Scan"
              required
              className="w-full px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50"
            />
          </div>

          {/* Schedule Type */}
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1.5">
              Schedule Type
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setScheduleType("interval")}
                className={cn(
                  "flex-1 px-3 py-2 rounded-lg border text-sm font-medium transition-colors",
                  scheduleType === "interval"
                    ? "bg-cyber-cyan/10 border-cyber-cyan/30 text-cyber-cyan"
                    : "bg-cyber-dark border-cyber-border text-muted-foreground hover:text-foreground"
                )}
              >
                <Clock className="h-4 w-4 inline mr-1.5" />
                Interval
              </button>
              <button
                type="button"
                onClick={() => setScheduleType("cron")}
                className={cn(
                  "flex-1 px-3 py-2 rounded-lg border text-sm font-medium transition-colors",
                  scheduleType === "cron"
                    ? "bg-cyber-cyan/10 border-cyber-cyan/30 text-cyber-cyan"
                    : "bg-cyber-dark border-cyber-border text-muted-foreground hover:text-foreground"
                )}
              >
                <Calendar className="h-4 w-4 inline mr-1.5" />
                Cron
              </button>
            </div>
          </div>

          {/* Schedule Input */}
          {scheduleType === "interval" ? (
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                Interval (hours)
              </label>
              <input
                type="number"
                min="0.5"
                step="0.5"
                value={intervalHours}
                onChange={(e) => setIntervalHours(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                Cron Expression
              </label>
              <input
                type="text"
                value={cronExpression}
                onChange={(e) => setCronExpression(e.target.value)}
                placeholder="0 9 * * 1"
                required
                className="w-full px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm font-mono focus:outline-none focus:border-cyber-cyan/50"
              />
              <p className="text-[10px] text-muted-foreground mt-1">
                Format: min hour day month weekday
              </p>
            </div>
          )}

          {/* Preview */}
          <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
            <p className="text-xs text-muted-foreground">Preview</p>
            <p className="text-sm font-medium text-cyber-cyan">{preview}</p>
          </div>

          {/* Sources */}
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1.5">
              Sources to Scan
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
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 rounded-lg bg-cyber-dark border border-cyber-border text-muted-foreground text-sm font-medium hover:text-foreground transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !name || selectedSources.length === 0}
              className="flex-1 px-4 py-2.5 rounded-lg bg-cyber-cyan/10 border border-cyber-cyan/30 text-cyber-cyan text-sm font-medium hover:bg-cyber-cyan/20 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin inline mr-1.5" />
              ) : null}
              {isEditing ? "Save Changes" : "Create Schedule"}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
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
