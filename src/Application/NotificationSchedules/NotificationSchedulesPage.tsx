import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Bell, BellRing, CalendarClock, CalendarX2, Clock, Loader2, Pencil, Plus, RefreshCw, Send, Trash2, Users } from "lucide-react";
import { PageHeader, LoadingState, ErrorState, EmptyState } from "@/CustomComponent/PageComponents";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePermissions } from "@/globalState/hooks/usePermissions";
import { getErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import {
  apiNotificationSchedule, apiNotificationScheduleActive, apiNotificationScheduleLookups, apiNotificationScheduleTest, apiNotificationSchedules,
} from "@/Services/Api";
import ScheduleDialog from "./ScheduleDialog";
import {
  describeAudience, describeDays, describeLastRun, emptyForm, fillDate, formatTime12, toForm, toPayload,
  type NotificationSchedule, type ScheduleForm, type ScheduleLookups,
} from "./scheduleModel";

const SCREEN = "NotificationSchedulesPage";

/**
 * Admin screen for scheduled notifications: pick a time (India time), the days, the text and who gets it; the notification service
 * sends it automatically (sql/10_notification_schedules.sql). Anyone with View can read the list; Create / Edit / Delete gate the buttons
 * here and are enforced again by the server.
 */
const NotificationSchedulesPage: React.FC = () => {
  const { canCreate, canEdit, canDelete } = usePermissions();
  const mayCreate = canCreate(SCREEN);
  const mayEdit = canEdit(SCREEN);
  const mayDelete = canDelete(SCREEN);

  const [items, setItems] = useState<NotificationSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lookups, setLookups] = useState<ScheduleLookups | null>(null);
  const [dialogForm, setDialogForm] = useState<ScheduleForm | null>(null);
  const [dialogKey, setDialogKey] = useState(0); // a new key = a fresh form every time the dialog is opened
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<NotificationSchedule | null>(null);

  // `loading` starts true, so the first fetch needs no "set loading" of its own; `load` is for refreshes after that.
  const fetchList = useCallback(async () => {
    try {
      const { data } = await axios.get(apiNotificationSchedules);
      setItems(data.data ?? []);
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the schedules"));
    } finally {
      setLoading(false);
    }
  }, []);
  // Initial fetch on mount (same pattern as useOrgDashboard): it only sets state after the request resolves.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void fetchList(); }, [fetchList]);
  const load = useCallback(async () => { setLoading(true); await fetchList(); }, [fetchList]);

  // The screen / people pickers are only needed once the dialog is opened.
  const ensureLookups = useCallback(async () => {
    if (lookups) return;
    try {
      const { data } = await axios.get(apiNotificationScheduleLookups);
      setLookups(data.data);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not load the screens and people"));
    }
  }, [lookups]);

  const openNew = () => { void ensureLookups(); setDialogForm(emptyForm()); setDialogKey((k) => k + 1); };
  const openEdit = (s: NotificationSchedule) => { void ensureLookups(); setDialogForm(toForm(s)); setDialogKey((k) => k + 1); };

  const save = async (form: ScheduleForm) => {
    setSaving(true);
    try {
      if (form.id != null) await axios.put(apiNotificationSchedule(form.id), toPayload(form));
      else await axios.post(apiNotificationSchedules, toPayload(form));
      toast.success(form.id != null ? "Schedule updated" : "Schedule created");
      setDialogForm(null);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not save the schedule"));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (s: NotificationSchedule, is_active: boolean) => {
    setBusyId(s.id);
    try {
      await axios.patch(apiNotificationScheduleActive(s.id), { is_active });
      toast.success(is_active ? `“${s.name}” resumed` : `“${s.name}” paused`);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not change the schedule"));
    } finally {
      setBusyId(null);
    }
  };

  const sendTest = async (s: NotificationSchedule) => {
    setBusyId(s.id);
    try {
      await axios.post(apiNotificationScheduleTest(s.id));
      toast.success("Test sent to you — check the bell (and your browser alert)");
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not send the test"));
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setBusyId(toDelete.id);
    try {
      await axios.delete(apiNotificationSchedule(toDelete.id));
      toast.success(`“${toDelete.name}” deleted`);
      setToDelete(null);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not delete the schedule"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex h-full min-h-full flex-col bg-muted/30">
      <PageHeader icon={CalendarClock} title="Notification Schedules" description="Send a notification at a set time on the days you choose — it appears in the bell and, if you want, as a browser alert">
        <Button variant="outline" className="gap-2" onClick={load} disabled={loading}>
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
        </Button>
        {mayCreate && (
          <Button className="gap-2" onClick={openNew} data-testid="new-schedule">
            <Plus className="h-4 w-4" /> New schedule
          </Button>
        )}
      </PageHeader>

      <div className="container mx-auto space-y-4 px-4 pb-6">
        <p className="flex items-start gap-2 rounded-lg border border-primary/15 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          Times are India time (IST). If the service is restarted around the time, it still sends within the next 3 hours of that day. Each person gets a schedule at most once a day.
        </p>

        {loading && items.length === 0 ? (
          <LoadingState message="Loading schedules…" />
        ) : error ? (
          <ErrorState message={error} />
        ) : items.length === 0 ? (
          <EmptyState icon={CalendarX2} message="No schedules yet" description={mayCreate ? "Create one to send a notification at a fixed time every day." : undefined}
            action={mayCreate ? <Button onClick={openNew} className="gap-2"><Plus className="h-4 w-4" />New schedule</Button> : undefined} />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Schedules">
            {items.map((s) => (
              <li key={s.id} data-testid="schedule-card" data-active={String(s.is_active)}
                className={cn("flex flex-col rounded-2xl border bg-card p-4 shadow-sm", !s.is_active && "opacity-80")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{s.name}</p>
                    <span className={cn("mt-1 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      s.is_active ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400"
                        : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400")}>
                      {s.is_active ? "Active" : "Paused"}
                    </span>
                  </div>
                  {mayEdit && (
                    <div className="flex shrink-0 items-center gap-2">
                      {busyId === s.id && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                      <Switch checked={s.is_active} disabled={busyId === s.id} onCheckedChange={(v) => toggleActive(s, v)} aria-label={s.is_active ? `Pause ${s.name}` : `Resume ${s.name}`} />
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-2xl font-bold tabular-nums tracking-tight" data-testid="schedule-time">{formatTime12(s.run_time)}</span>
                  <span className="text-sm text-muted-foreground">{describeDays(s.days)}</span>
                </div>

                <div className="mt-3 rounded-lg border bg-muted/30 p-3 text-sm">
                  <p className="font-medium">{fillDate(s.title)}</p>
                  {s.message && <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-xs text-muted-foreground">{fillDate(s.message)}</p>}
                </div>

                <ul className="mt-3 space-y-1.5 text-xs text-muted-foreground">
                  <li className="flex items-start gap-2"><Users className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{describeAudience(s)}</span></li>
                  <li className="flex items-start gap-2">
                    {s.send_push ? <BellRing className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Bell className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                    <span>{s.send_push ? "Bell + browser alert" : "Bell only"}</span>
                  </li>
                  <li className="flex items-start gap-2"><Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span data-testid="schedule-last-run">{describeLastRun(s)}</span></li>
                </ul>

                {(mayEdit || mayDelete) && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3">
                    {mayEdit && (
                      <>
                        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => openEdit(s)}><Pencil className="h-3.5 w-3.5" />Edit</Button>
                        <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => sendTest(s)} disabled={busyId === s.id} title="Send this notification to yourself now"><Send className="h-3.5 w-3.5" />Send test to me</Button>
                      </>
                    )}
                    {mayDelete && (
                      <Button size="sm" variant="ghost" className="ml-auto gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setToDelete(s)} aria-label={`Delete ${s.name}`}>
                        <Trash2 className="h-3.5 w-3.5" />Delete
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ScheduleDialog key={dialogKey} open={dialogForm != null} initial={dialogForm ?? emptyForm()} lookups={lookups} saving={saving} onSave={save} onClose={() => setDialogForm(null)} />

      <Dialog open={toDelete != null} onOpenChange={(o) => { if (!o && busyId == null) setToDelete(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this schedule?</DialogTitle>
            <DialogDescription>
              “{toDelete?.name}” will stop sending. Notifications already sent stay in people's bells until they expire.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)} disabled={busyId != null}>Keep it</Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={busyId != null} data-testid="confirm-delete">
              {busyId != null && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default NotificationSchedulesPage;
