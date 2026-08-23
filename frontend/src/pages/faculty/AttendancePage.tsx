/**
 * FaceAttend — Faculty Attendance Sessions Page (Phase 6 / Phase 13)
 *
 * Phase 13: Real-time attendance via WebSocket (LiveAttendancePanel)
 * replaces the 5-second polling in the active session view.
 */
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Play, Square, X, Users, Clock, MapPin,
  CheckCircle2, XCircle, Clock3, BookOpen,
  RefreshCw, Plus, Loader2, Copy, Check, AlertCircle,
  ChevronRight, Calendar,
} from "lucide-react";

import {
  attendanceApi,
  type AttendanceSession,
  type AttendanceRecord,
  type AttendanceStatus,
} from "@/features/attendance/api";
import { timetableApi } from "@/features/timetable/api";
import { facultyApi } from "@/features/faculty/api";
import { useAuthStore } from "@/store/authStore";
import { LiveAttendancePanel } from "@/components/LiveAttendancePanel";  // Phase 13
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

// ---- Status helpers ----
const SESSION_STATUS_STYLES: Record<AttendanceSession["status"], string> = {
  SCHEDULED: "text-slate-400 bg-slate-800/60 border-slate-700/40",
  ACTIVE:    "text-emerald-400 bg-emerald-950/60 border-emerald-700/40",
  COMPLETED: "text-blue-400 bg-blue-950/60 border-blue-700/40",
  CANCELLED: "text-red-400 bg-red-950/60 border-red-700/40",
};

const RECORD_STATUS_ICONS: Record<AttendanceStatus, React.ReactNode> = {
  PRESENT: <CheckCircle2 size={13} className="text-emerald-400" />,
  ABSENT:  <XCircle size={13} className="text-red-400" />,
  LATE:    <Clock3 size={13} className="text-amber-400" />,
  EXCUSED: <CheckCircle2 size={13} className="text-blue-400" />,
};

// ---- Session Code Display ----
function SessionCodeBadge({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      onClick={copy}
      className="flex items-center gap-2 bg-white/10 hover:bg-white/15 border border-white/20 rounded-xl px-4 py-3 transition-colors group"
    >
      <span className="font-mono text-3xl font-bold text-white tracking-[0.25em]">{code}</span>
      <span className="text-slate-400 group-hover:text-white transition-colors">
        {copied ? <Check size={16} className="text-emerald-400" /> : <Copy size={16} />}
      </span>
    </button>
  );
}

// ---- Manual Mark Modal ----
const markSchema = z.object({
  status: z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED"]),
  rejection_reason: z.string().optional().default(""),
});

function ManualMarkModal({
  open,
  onClose,
  session,
  record,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  session: AttendanceSession;
  record?: AttendanceRecord;
  onSaved: () => void;
}) {
  const [studentId, setStudentId] = useState(record?.student_id ?? "");
  const [markError, setMarkError] = useState("");
  const { register, handleSubmit, watch, setValue, formState: { isSubmitting } } = useForm<z.infer<typeof markSchema>>({
    resolver: zodResolver(markSchema),
    defaultValues: { status: (record?.status as "PRESENT" | "ABSENT" | "LATE" | "EXCUSED") ?? "PRESENT", rejection_reason: "" },
  });

  const onSubmit = async (data: z.infer<typeof markSchema>) => {
    setMarkError("");
    try {
      await attendanceApi.manualMark(
        session.id,
        studentId.trim(),
        data.status as AttendanceStatus,
        data.rejection_reason,
      );
      onSaved();
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? "Failed to mark attendance.";
      setMarkError(msg);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Manual Attendance Mark</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-slate-300 text-sm">Student Roll Number</Label>
            <Input
              value={studentId}
              onChange={(e) => { setStudentId(e.target.value); setMarkError(""); }}
              placeholder="e.g. CSE-2021-001"
              className="bg-white/5 border-white/10 text-white h-10 font-mono text-sm"
              autoFocus
            />
            <p className="text-slate-600 text-xs">Enter the student's roll number exactly as registered</p>
          </div>
          <div className="space-y-1.5">
            <Label className="text-slate-300 text-sm">Status</Label>
            <Select value={watch("status")} onValueChange={(v) => setValue("status", v as "PRESENT" | "ABSENT" | "LATE" | "EXCUSED")}>
              <SelectTrigger className="bg-white/5 border-white/10 text-white h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PRESENT">✅ Present</SelectItem>
                <SelectItem value="LATE">⏰ Late</SelectItem>
                <SelectItem value="ABSENT">❌ Absent</SelectItem>
                <SelectItem value="EXCUSED">💼 Excused</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {watch("status") !== "PRESENT" && (
            <div className="space-y-1.5">
              <Label className="text-slate-300 text-sm">Reason (optional)</Label>
              <Input
                placeholder="Reason for absence or excuse…"
                className="bg-white/5 border-white/10 text-white h-10 placeholder:text-slate-600"
                {...register("rejection_reason")}
              />
            </div>
          )}

          {markError && (
            <div className="flex items-start gap-2 text-red-400 text-xs bg-red-950/30 border border-red-800/40 rounded-lg px-3 py-2">
              <AlertCircle size={13} className="shrink-0 mt-0.5" />
              <span>{markError}</span>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm"
              className="border-white/10 text-slate-300 hover:bg-white/5" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm"
              className="bg-white text-slate-900 hover:bg-white/90" disabled={isSubmitting || !studentId.trim()}>
              {isSubmitting && <Loader2 className="animate-spin" size={14} />}
              Mark Attendance
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---- Active Session Panel ----
function ActiveSessionPanel({
  session,
  onStart,
  onEnd,
  onCancel,
}: {
  session: AttendanceSession;
  onStart?: () => void;
  onEnd: () => void;
  onCancel: () => void;
}) {
  const [markOpen, setMarkOpen] = useState(false);
  const queryClient = useQueryClient();

  const { data: records, refetch } = useQuery({
    queryKey: ["session-records", session.id],
    queryFn: () => attendanceApi.getRecords(session.id),
    refetchInterval: 30_000, // Phase 13: reduced poll — WS handles live updates
  });

  const allRecords = records?.results ?? [];
  const presentCount = allRecords.filter((r) => r.status === "PRESENT" || r.status === "LATE").length;

  return (
    <div className="space-y-4">
      {/* Live Banner */}
      <div className="rounded-xl bg-emerald-950/40 border border-emerald-700/40 p-5">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            {session.status === "ACTIVE" ? (
              <div className="flex items-center gap-2 mb-2">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                <span className="text-emerald-400 font-semibold text-sm">Session Active</span>
              </div>
            ) : session.status === "SCHEDULED" ? (
              <div className="flex items-center gap-2 mb-2">
                <span className="relative inline-flex rounded-full h-2 w-2 bg-slate-500" />
                <span className="text-slate-400 font-semibold text-sm">Session Scheduled</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 mb-2">
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
                <span className="text-blue-400 font-semibold text-sm">Session {session.status.toLowerCase()}</span>
              </div>
            )}
            <p className="text-white font-bold text-lg">
              {session.subject_code} — {session.subject_name}
            </p>
            <p className="text-slate-400 text-sm">
              Sec {session.section_name} · {session.room_name ?? "No room"} ·{" "}
              {presentCount}/{session.total_students || "—"} marked
            </p>
          </div>

          {/* Session Code */}
          {session.session_code && (
            <div className="text-center">
              <p className="text-slate-400 text-xs mb-2">Share code with students</p>
              <SessionCodeBadge code={session.session_code} />
            </div>
          )}
        </div>

        {/* Valid until */}
        {session.valid_until && (
          <div className="mt-4 flex items-center gap-2 text-slate-400 text-xs">
            <Clock size={11} />
            Window closes at {new Date(session.valid_until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </div>
        )}

        {/* Actions */}
        <div className="mt-4 flex items-center gap-2">
          {session.status === "ACTIVE" && (
            <Button size="sm" variant="outline"
              className="border-white/10 text-slate-300 hover:bg-white/5"
              onClick={() => setMarkOpen(true)}>
              <Plus size={13} /> Manual Mark
            </Button>
          )}
          <Button size="sm" variant="outline"
            className="border-white/10 text-slate-300 hover:bg-white/5"
            onClick={() => refetch()}>
            <RefreshCw size={13} />
          </Button>
          <div className="ml-auto flex items-center gap-2">
            {session.status === "SCHEDULED" && onStart && (
              <Button size="sm"
                className="bg-emerald-600 hover:bg-emerald-500 text-white border-0"
                onClick={onStart}>
                <Play size={12} /> Start Session
              </Button>
            )}
            {session.status === "ACTIVE" && (
              <Button size="sm"
                className="bg-blue-600 hover:bg-blue-500 text-white border-0"
                onClick={onEnd}>
                <Square size={12} /> End Session
              </Button>
            )}
            {(session.status === "SCHEDULED" || session.status === "ACTIVE") && (
              <Button size="sm" variant="outline"
                className="border-red-800/50 text-red-400 hover:bg-red-950/40"
                onClick={onCancel}>
                <X size={13} /> Cancel
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Phase 13: Live Attendance WebSocket Panel (Only show if ACTIVE) */}
      {session.status === "ACTIVE" && (
        <div className="bg-white/3 border border-white/8 rounded-xl p-4">
          <LiveAttendancePanel sessionId={session.id} />
        </div>
      )}

      {/* Attendance Roll */}
      <div className="bg-white/3 border border-white/8 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between">
          <h3 className="text-slate-300 font-semibold text-sm">Attendance Roll</h3>
          <span className="text-slate-500 text-xs">{allRecords.length} records</span>
        </div>
        {allRecords.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10">
            <Users className="w-8 h-8 text-slate-700 mb-2" />
            <p className="text-slate-500 text-sm">Waiting for students…</p>
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {allRecords.map((record) => (
              <div key={record.id} className="flex items-center justify-between px-4 py-3 hover:bg-white/3 transition-colors">
                <div className="flex items-center gap-3">
                  {RECORD_STATUS_ICONS[record.status]}
                  <div>
                    <p className="text-white text-sm font-medium">{record.student_name}</p>
                    <p className="text-slate-500 text-xs">{record.student_id}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-right">
                  <div>
                    <Badge
                      variant={record.status === "PRESENT" ? "success" : record.status === "LATE" ? "warning" : "secondary"}
                      className="text-[11px]"
                    >
                      {record.status}
                    </Badge>
                    <p className="text-slate-600 text-[11px] mt-0.5">
                      {record.verification_method} · {new Date(record.marked_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {markOpen && (
        <ManualMarkModal
          open={true}
          onClose={() => setMarkOpen(false)}
          session={session}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ["session-records", session.id] });
            queryClient.invalidateQueries({ queryKey: ["attendance-today"] });
          }}
        />
      )}
    </div>
  );
}

// ---- Session Card ----
function SessionCard({
  session,
  onStart,
  onEnd,
  onCancel,
  onSelect,
}: {
  session: AttendanceSession;
  onStart: (id: string) => void;
  onEnd: (id: string) => void;
  onCancel: (id: string) => void;
  onSelect: (s: AttendanceSession) => void;
}) {
  return (
    <div
      className={`border rounded-xl p-4 cursor-pointer transition-all ${SESSION_STATUS_STYLES[session.status]}`}
      onClick={() => onSelect(session)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="font-mono text-xs bg-white/10 px-2 py-0.5 rounded text-slate-300">
              {session.subject_code}
            </span>
            <Badge
              variant={session.status === "ACTIVE" ? "success" : session.status === "COMPLETED" ? "secondary" : "outline"}
              className="text-[11px] h-5"
            >
              {session.status}
            </Badge>
          </div>
          <p className="text-white font-semibold text-sm">{session.subject_name}</p>
          <p className="text-slate-400 text-xs mt-0.5">Sec {session.section_name}</p>
        </div>
        <ChevronRight size={15} className="text-slate-500 mt-1 flex-shrink-0" />
      </div>

      <div className="mt-3 flex items-center gap-4 text-xs text-slate-500">
        {session.room_name && (
          <span className="flex items-center gap-1"><MapPin size={10} />{session.room_name}</span>
        )}
        {session.valid_from && (
          <span className="flex items-center gap-1">
            <Clock size={10} />
            {new Date(session.valid_from).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
        <span className="flex items-center gap-1">
          <Users size={10} />
          {session.attendance_count}/{session.total_students || "—"}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
        {session.status === "SCHEDULED" && (
          <Button size="sm"
            className="h-7 text-xs bg-emerald-600 hover:bg-emerald-500 text-white border-0"
            onClick={() => onStart(session.id)}>
            <Play size={11} /> Start
          </Button>
        )}
        {session.status === "ACTIVE" && (
          <Button size="sm"
            className="h-7 text-xs bg-blue-600 hover:bg-blue-500 text-white border-0"
            onClick={() => onEnd(session.id)}>
            <Square size={11} /> End
          </Button>
        )}
        {(session.status === "SCHEDULED" || session.status === "ACTIVE") && (
          <Button size="sm" variant="outline"
            className="h-7 text-xs border-red-800/50 text-red-400 hover:bg-red-950/40"
            onClick={() => onCancel(session.id)}>
            <X size={11} /> Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Create Session Modal ─────────────────────────────────────────────────────
function CreateSessionModal({
  isOpen,
  onClose,
  onCreate,
  isLoading
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (timetable_entry_id: string) => void;
  isLoading: boolean;
}) {
  const { data: myFaculty, isLoading: isLoadingProfile } = useQuery({
    queryKey: ["my-faculty-profile"],
    queryFn: () => facultyApi.me(),
  });

  const { data: ttData, isLoading: isLoadingTt } = useQuery({
    queryKey: ["faculty-timetable", myFaculty?.id],
    queryFn: () => timetableApi.list({ faculty: myFaculty!.id, page_size: 100 }),
    enabled: !!myFaculty?.id,
  });

  const [selectedEntry, setSelectedEntry] = useState<string>("");

  const isDataLoading = isLoadingProfile || isLoadingTt;

  return (
    <Dialog open={isOpen} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md bg-slate-900 border-white/10 shadow-2xl">
        <DialogHeader>
          <DialogTitle className="text-white">Create New Session</DialogTitle>
          <div className="text-slate-400 text-sm">
            Select a class from your timetable to start an attendance session.
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {isDataLoading ? (
            <div className="text-sm text-slate-400 flex items-center gap-2">
              <Loader2 className="animate-spin" size={14} /> Loading your timetable...
            </div>
          ) : (
            <div className="space-y-2">
              <Label className="text-slate-300">Select Class</Label>
              <Select value={selectedEntry} onValueChange={setSelectedEntry}>
                <SelectTrigger className="bg-white/5 border-white/10 text-white">
                  <SelectValue placeholder="Choose from timetable" />
                </SelectTrigger>
                <SelectContent className="z-[200] max-h-60 overflow-y-auto">
                  {ttData?.results?.map((tt: any) => (
                    <SelectItem key={tt.id} value={tt.id}>
                      {tt.subject_name} ({tt.section_name}) — {tt.day_display} {tt.start_time}
                    </SelectItem>
                  ))}
                  {(!ttData?.results || ttData.results.length === 0) && (
                    <SelectItem value="none" disabled>No timetable entries found</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} className="text-slate-300 border-white/10 hover:bg-white/5">Cancel</Button>
          <Button 
            className="bg-emerald-600 hover:bg-emerald-500 text-white" 
            disabled={!selectedEntry || selectedEntry === "none" || isLoading}
            onClick={() => onCreate(selectedEntry)}
          >
            {isLoading && <Loader2 className="animate-spin mr-2" size={14} />}
            Create Session
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---- Main Page ----
export default function FacultyAttendancePage() {
  const [activeSession, setActiveSession] = useState<AttendanceSession | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const queryClient = useQueryClient();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["attendance-today"],
    queryFn: () => attendanceApi.today(),
    refetchInterval: 10000,
  });

  const startMutation = useMutation({
    mutationFn: (id: string) => attendanceApi.startSession(id, 60),
    onSuccess: (updatedSession) => {
      queryClient.invalidateQueries({ queryKey: ["attendance-today"] });
      setActiveSession(updatedSession);
    },
  });

  const createMutation = useMutation({
    mutationFn: (timetable_entry: string) => attendanceApi.createSession({ 
      timetable_entry,
    }),
    onSuccess: (newSession) => {
      queryClient.invalidateQueries({ queryKey: ["attendance-today"] });
      setActiveSession(newSession);
      setCreateOpen(false);
    }
  });

  const endMutation = useMutation({
    mutationFn: (id: string) => attendanceApi.endSession(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["attendance-today"] });
      setActiveSession(null);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => attendanceApi.cancelSession(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["attendance-today"] });
      setActiveSession(null);
    },
  });

  const sessions = data?.results ?? [];
  const active = sessions.find((s) => s.status === "ACTIVE");
  const scheduled = sessions.filter((s) => s.status === "SCHEDULED");
  const completed = sessions.filter((s) => s.status === "COMPLETED" || s.status === "CANCELLED");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Attendance</h1>
          <p className="text-slate-400 text-sm mt-1">
            {new Date().toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm"
            className="border-white/10 text-slate-300 hover:bg-white/5"
            onClick={() => refetch()}>
            <RefreshCw size={13} />
          </Button>
          <Button size="sm"
            className="bg-white text-slate-900 hover:bg-white/90"
            onClick={() => setCreateOpen(true)}>
            <Plus size={14} /> New Session
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <RefreshCw className="animate-spin text-slate-500" size={20} />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: session list */}
          <div className="lg:col-span-1 space-y-4">
            {/* Active */}
            {active && (
              <div>
                <p className="text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2">Active Now</p>
                <SessionCard
                  session={active}
                  onStart={(id) => startMutation.mutate(id)}
                  onEnd={(id) => endMutation.mutate(id)}
                  onCancel={(id) => cancelMutation.mutate(id)}
                  onSelect={setActiveSession}
                />
              </div>
            )}

            {/* Scheduled */}
            {scheduled.length > 0 && (
              <div>
                <p className="text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2">Scheduled Today</p>
                <div className="space-y-2">
                  {scheduled.map((s) => (
                    <SessionCard key={s.id} session={s}
                      onStart={(id) => startMutation.mutate(id)}
                      onEnd={(id) => endMutation.mutate(id)}
                      onCancel={(id) => cancelMutation.mutate(id)}
                      onSelect={setActiveSession}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Empty state */}
            {sessions.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 bg-white/3 border border-white/8 rounded-xl">
                <Calendar className="w-10 h-10 text-slate-700 mb-3" />
                <p className="text-slate-400 text-sm">No sessions today</p>
                <button
                  className="mt-3 text-sm text-white underline underline-offset-4"
                  onClick={() => setCreateOpen(true)}
                >
                  Create a session
                </button>
              </div>
            )}

            {/* Completed today */}
            {completed.length > 0 && (
              <div>
                <p className="text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2">Completed Today</p>
                <div className="space-y-2">
                  {completed.map((s) => (
                    <SessionCard key={s.id} session={s}
                      onStart={() => {}}
                      onEnd={() => {}}
                      onCancel={() => {}}
                      onSelect={setActiveSession}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Active session panel or placeholder */}
          <div className="lg:col-span-2">
            {activeSession ? (
              <ActiveSessionPanel
                session={activeSession}
                onStart={() => startMutation.mutate(activeSession.id)}
                onEnd={() => endMutation.mutate(activeSession.id)}
                onCancel={() => cancelMutation.mutate(activeSession.id)}
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-full min-h-64 bg-white/3 border border-white/8 rounded-xl">
                <BookOpen className="w-10 h-10 text-slate-700 mb-3" />
                <p className="text-slate-400 text-sm">Select a session to manage</p>
                <p className="text-slate-600 text-xs mt-1">Start a scheduled class or create a new session</p>
              </div>
            )}
          </div>
        </div>
      )}

      {createOpen && (
        <CreateSessionModal
          isOpen={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreate={(tt_id) => createMutation.mutate(tt_id)}
          isLoading={createMutation.isPending}
        />
      )}
    </div>
  );
}
