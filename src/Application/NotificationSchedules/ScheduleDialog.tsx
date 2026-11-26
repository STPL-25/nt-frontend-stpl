import React, { useMemo, useState } from "react";
import { Bell, Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  DAYS, EVERY_DAY, TYPE_OPTIONS, WEEKDAYS, describeDays, fillDate, formatTime12, validateForm,
  type AudienceType, type FormErrors, type NotificationType, type ScheduleForm, type ScheduleLookups,
} from "./scheduleModel";

interface Props {
  open: boolean;
  initial: ScheduleForm;
  lookups: ScheduleLookups | null;
  saving: boolean;
  onSave: (form: ScheduleForm) => void;
  onClose: () => void;
}

const AUDIENCES: { value: AudienceType; label: string; hint: string }[] = [
  { value: "ALL", label: "Everyone", hint: "Every active staff and non-staff login" },
  { value: "SCREEN", label: "People with access to a screen", hint: "e.g. everyone who can approve POs" },
  { value: "USERS", label: "Specific people", hint: "Pick them by name" },
];

const selectClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60";

const FieldError: React.FC<{ id: string; message?: string }> = ({ id, message }) =>
  message ? <p id={id} role="alert" className="mt-1 text-xs text-destructive">{message}</p> : null;

const ScheduleDialog: React.FC<Props> = ({ open, initial, lookups, saving, onSave, onClose }) => {
  // Starts from `initial` on every mount - the page gives the dialog a new `key` each time it is opened, so there is
  // no effect copying props into state.
  const [form, setForm] = useState<ScheduleForm>(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [userSearch, setUserSearch] = useState("");

  const set = <K extends keyof ScheduleForm>(key: K, value: ScheduleForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  // Functional updates: two toggles before a re-render must both count.
  const toggleDay = (n: number) =>
    setForm((f) => ({ ...f, days: f.days.includes(n) ? f.days.filter((d) => d !== n) : [...f.days, n].sort((a, b) => a - b) }));

  // screens grouped for the dropdown
  const screenGroups = useMemo(() => {
    const groups = new Map<string, NonNullable<ScheduleLookups["screens"]>>();
    for (const s of lookups?.screens ?? []) {
      const g = s.group_name?.trim() || "Other";
      groups.set(g, [...(groups.get(g) ?? []), s]);
    }
    return Array.from(groups.entries());
  }, [lookups]);

  const shownUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return (lookups?.users ?? []).filter((u) => !q || `${u.id} ${u.detail ?? ""} ${u.detail2 ?? ""} ${u.kind}`.toLowerCase().includes(q));
  }, [lookups, userSearch]);

  const toggleUser = (id: string) =>
    setForm((f) => ({ ...f, audience_users: f.audience_users.includes(id) ? f.audience_users.filter((u) => u !== id) : [...f.audience_users, id] }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = validateForm(form);
    setErrors(found);
    if (Object.keys(found).length === 0) onSave(form);
  };

  const editing = form.id != null;
  const today = new Date();

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:w-full sm:max-w-2xl" data-testid="schedule-dialog">
        <DialogHeader className="border-b px-4 py-4 pr-12 sm:px-6">
          <DialogTitle>{editing ? "Edit schedule" : "New schedule"}</DialogTitle>
          <DialogDescription>Sends a notification at the same time on the chosen days. Times are India time (IST).</DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6">
            <div>
              <Label htmlFor="sch-name">Name</Label>
              <Input id="sch-name" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Evening approvals reminder" maxLength={100}
                aria-invalid={!!errors.name} aria-describedby="sch-name-err" className="mt-1.5" />
              <p className="mt-1 text-xs text-muted-foreground">Only for you — people don't see it.</p>
              <FieldError id="sch-name-err" message={errors.name} />
            </div>

            <div className="space-y-4 rounded-xl border bg-muted/20 p-4">
              <p className="text-sm font-semibold">What people receive</p>
              <div>
                <Label htmlFor="sch-title">Title</Label>
                <Input id="sch-title" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Daily reminder – {date}" maxLength={255}
                  aria-invalid={!!errors.title} aria-describedby="sch-title-err" className="mt-1.5" />
                <FieldError id="sch-title-err" message={errors.title} />
              </div>
              <div>
                <Label htmlFor="sch-message">Message <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <Textarea id="sch-message" value={form.message} onChange={(e) => set("message", e.target.value)} rows={3} maxLength={1000}
                  placeholder="e.g. Please log in and check your pending items." className="mt-1.5" />
                <p className="mt-1 text-xs text-muted-foreground">Write <code className="rounded bg-muted px-1">{"{date}"}</code> to insert the day's date.</p>
              </div>
              <div className="sm:w-56">
                <Label htmlFor="sch-type">Looks like</Label>
                <select id="sch-type" value={form.type} onChange={(e) => set("type", e.target.value as NotificationType)} className={cn(selectClass, "mt-1.5")}>
                  {TYPE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div className="flex items-start gap-3 rounded-lg border bg-background p-3" aria-label="Preview">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Bell className="h-4 w-4" /></span>
                <div className="min-w-0 text-sm">
                  <p className="font-semibold" data-testid="schedule-preview-title">{fillDate(form.title, today) || <span className="text-muted-foreground">Title</span>}</p>
                  {form.message.trim() && <p className="mt-0.5 whitespace-pre-line text-xs text-muted-foreground" data-testid="schedule-preview-message">{fillDate(form.message, today)}</p>}
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
              <div>
                <Label htmlFor="sch-time">Time (IST)</Label>
                <Input id="sch-time" type="time" value={form.run_time} onChange={(e) => set("run_time", e.target.value)}
                  aria-required aria-invalid={!!errors.run_time} aria-describedby="sch-time-err" className="mt-1.5" />
                <p className="mt-1 text-xs text-muted-foreground">{form.run_time ? formatTime12(form.run_time) : "Choose when to send"}</p>
                <FieldError id="sch-time-err" message={errors.run_time} />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label>Days</Label>
                  <span className="text-xs text-muted-foreground">{describeDays(form.days)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Days of the week">
                  {DAYS.map((d) => (
                    <button key={d.n} type="button" onClick={() => toggleDay(d.n)} aria-pressed={form.days.includes(d.n)} title={d.long}
                      className={cn("h-9 min-w-11 rounded-md border px-2 text-xs font-medium transition-colors",
                        form.days.includes(d.n) ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted")}>
                      {d.short}
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 flex gap-3 text-xs">
                  <button type="button" className="text-primary hover:underline" onClick={() => set("days", [...EVERY_DAY])}>Every day</button>
                  <button type="button" className="text-primary hover:underline" onClick={() => set("days", [...WEEKDAYS])}>Mon – Fri</button>
                </div>
                <FieldError id="sch-days-err" message={errors.days} />
              </div>
            </div>

            {/* min-w-0: a <fieldset> defaults to min-width: min-content, which would stretch it past a phone screen */}
            <fieldset className="min-w-0 space-y-3">
              <legend className="mb-1 text-sm font-semibold">Who receives it</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {AUDIENCES.map((a) => (
                  <label key={a.value} className={cn("flex cursor-pointer flex-col rounded-lg border p-3 text-sm transition-colors",
                    form.audience_type === a.value ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "hover:bg-muted/40")}>
                    <span className="flex items-center gap-2 font-medium">
                      <input type="radio" name="audience" value={a.value} checked={form.audience_type === a.value} onChange={() => set("audience_type", a.value)} className="accent-primary" />
                      {a.label}
                    </span>
                    <span className="mt-1 pl-6 text-xs text-muted-foreground">{a.hint}</span>
                  </label>
                ))}
              </div>

              {form.audience_type === "SCREEN" && (
                <div className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="sch-screen">Screen</Label>
                    <select id="sch-screen" value={form.audience_screen_id ?? ""} disabled={!lookups}
                      onChange={(e) => set("audience_screen_id", e.target.value ? Number(e.target.value) : null)}
                      aria-invalid={!!errors.screen} aria-describedby="sch-screen-err" className={cn(selectClass, "mt-1.5")}>
                      <option value="">{lookups ? "Choose a screen…" : "Loading…"}</option>
                      {screenGroups.map(([group, screens]) => (
                        <optgroup key={group} label={group}>
                          {screens.map((s) => <option key={s.screen_id} value={s.screen_id}>{s.screen_name}</option>)}
                        </optgroup>
                      ))}
                    </select>
                    <FieldError id="sch-screen-err" message={errors.screen} />
                  </div>
                  <div>
                    <Label htmlFor="sch-perm">Who exactly</Label>
                    <select id="sch-perm" value={form.audience_permission_id ?? ""} disabled={!lookups}
                      onChange={(e) => set("audience_permission_id", e.target.value ? Number(e.target.value) : null)} className={cn(selectClass, "mt-1.5")}>
                      <option value="">Anyone who has the screen</option>
                      {(lookups?.permissions ?? []).map((p) => <option key={p.permission_id} value={p.permission_id}>Only those who can {p.permission_name}</option>)}
                    </select>
                  </div>
                </div>
              )}

              {form.audience_type === "USERS" && (
                <div className="rounded-lg border bg-muted/20 p-3">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} placeholder="Search by ID, department or name…" aria-label="Search people" className="h-9 pl-8" />
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground" data-testid="picked-count">{form.audience_users.length} picked</span>
                  </div>
                  <div className="mt-2 flex gap-3 text-xs">
                    <button type="button" className="text-primary hover:underline" onClick={() => set("audience_users", Array.from(new Set([...form.audience_users, ...shownUsers.map((u) => u.id)])))}>Pick all shown</button>
                    <button type="button" className="text-primary hover:underline" onClick={() => set("audience_users", [])}>Clear</button>
                  </div>
                  <ul className="mt-2 max-h-56 divide-y overflow-y-auto rounded-md border bg-background" aria-label="People">
                    {!lookups && <li className="p-3 text-sm text-muted-foreground">Loading…</li>}
                    {lookups && shownUsers.length === 0 && <li className="p-3 text-sm text-muted-foreground">No one matches.</li>}
                    {shownUsers.map((u) => (
                      <li key={u.id}>
                        <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/40">
                          <input type="checkbox" checked={form.audience_users.includes(u.id)} onChange={() => toggleUser(u.id)} className="accent-primary" />
                          <span className="font-mono text-xs">{u.id}</span>
                          <span className="min-w-0 flex-1 truncate text-muted-foreground">{[u.detail, u.detail2].filter(Boolean).join(" · ")}</span>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">{u.kind}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <FieldError id="sch-users-err" message={errors.users} />
                </div>
              )}
            </fieldset>

            <div className="space-y-3 rounded-xl border p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <Label htmlFor="sch-push" className="text-sm font-medium">Also send a browser alert</Label>
                  <p className="mt-0.5 text-xs text-muted-foreground">Pops up on devices where the person turned alerts on — even if the app is closed. Off = bell only. A late-night alert can wake people.</p>
                </div>
                <Switch id="sch-push" checked={form.send_push} onCheckedChange={(v) => set("send_push", v)} />
              </div>
              <div className="flex items-start justify-between gap-4 border-t pt-3">
                <div>
                  <Label htmlFor="sch-active" className="text-sm font-medium">Active</Label>
                  <p className="mt-0.5 text-xs text-muted-foreground">Paused schedules are kept but send nothing. A schedule saved after today's time starts from the next day.</p>
                </div>
                <Switch id="sch-active" checked={form.is_active} onCheckedChange={(v) => set("is_active", v)} />
              </div>
            </div>
          </div>

          <DialogFooter className="border-t px-4 py-3 sm:px-6">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}><X className="mr-1.5 h-4 w-4" />Cancel</Button>
            <Button type="submit" disabled={saving} data-testid="schedule-save">
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {editing ? "Save changes" : "Create schedule"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ScheduleDialog;
